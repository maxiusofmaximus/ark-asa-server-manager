import { useEffect, useRef } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { logger } from '../services/logger'
import type { ServerConfig } from '../types'

interface Options {
  config:           ServerConfig | null
  minimizeToTray:   boolean
  onError: (message: string) => void
  /** Called when a dormant map receives a connection attempt and ARK starts. */
  onDemandWaking?:  (map: string) => void
  /** Called when a dormant map's ARK has finished loading and is ready. */
  onDemandReady?:   (map: string) => void
}

export function useTauriEvents(options: Options): void {
  const current = useRef(options)
  current.current = options
  const ready = useRef(false)

  // Register once. The native window owns CloseRequested, including during startup.
  useEffect(() => {
    if (!('__TAURI_INTERNALS__' in window)) return
    let disposed = false
    let exiting = false
    const cleanup: Array<() => void> = []
    function track(unlisten: () => void) {
      if (disposed) unlisten()
      else cleanup.push(unlisten)
    }

    listen('tray-quit', async () => {
      if (disposed || exiting) return
      exiting = true
      try {
        await invoke('quit_app', { config: current.current.config })
      } catch (error) {
        exiting = false
        logger.warn('Exit failed', error)
        current.current.onError('No se pudo guardar al salir. El gestor sigue abierto. ' + String(error))
      }
    }).then(unlisten => {
      track(unlisten)
      if (disposed) return
      ready.current = true
      return invoke('set_minimize_to_tray', {
        enabled: current.current.minimizeToTray, listenerReady: true,
      })
    }).catch(error => {
      logger.warn('Tray setup failed', error)
      current.current.onError('No se pudo configurar el cierre del gestor.')
    })

    listen<string>('on-demand-waking', ev => current.current.onDemandWaking?.(ev.payload))
      .then(track).catch(error => logger.warn('Wake listener failed', error))
    listen<string>('on-demand-ready', ev => current.current.onDemandReady?.(ev.payload))
      .then(track).catch(error => logger.warn('Ready listener failed', error))

    return () => {
      disposed = true
      if (ready.current) {
        ready.current = false
        void invoke('set_minimize_to_tray', { enabled: true, listenerReady: false })
          .catch(error => logger.warn('Tray cleanup failed', error))
      }
      cleanup.forEach(unlisten => unlisten())
    }
  }, [])

  const { minimizeToTray } = options
  useEffect(() => {
    if (!ready.current) return
    void invoke('set_minimize_to_tray', { enabled: minimizeToTray }).catch(error => {
      logger.warn('Tray preference failed', error)
      current.current.onError('No se pudo aplicar la preferencia de cierre.')
    })
  }, [minimizeToTray])
}
