/**
 * useServerLifecycle
 *
 * Encapsulates all server-running state and the start/stop handlers so
 * App.tsx stays lean (SRP).  Also owns the crash-detection poll.
 */
import { useState, useEffect, useCallback, useMemo } from 'react'
import { listen } from '@tauri-apps/api/event'
import { invoke } from '../services/tauri'
import { logger } from '../services/logger'
import { useBackupStore } from '../stores/backupStore'
import type { ServerConfig, MapInstanceStatus, ServerStatusEvent } from '../types'

interface LifecycleEvent {
  phase: 'starting' | 'running' | 'stopping' | 'stopped' | 'crashed' | 'error'
  observed_at_ms: number
}

interface Options {
  config:     ServerConfig | null
  setSaving:  (v: boolean) => void
  /** Called with a non-null string to show a transient error banner. */
  setError:   (msg: string | null) => void
  /** Used to block server start when internet is unavailable. */
  online?:    boolean
}

export interface ServerLifecycle {
  serverRunning:    boolean
  stubsRunning:     boolean
  isServerStarting: boolean
  isServerStopping: boolean
  mapStatuses:      MapInstanceStatus[]
  handleStartServer: (mapIndex?: number, selected?: ServerConfig, startupId?: string) => Promise<string | void>
  handleStopServer:  (mapIndex?: number) => Promise<void>
}

export function useServerLifecycle({ config, setSaving, setError, online = true }: Options): ServerLifecycle {
  const [mapStatuses,      setMapStatuses]      = useState<MapInstanceStatus[]>([])
  const [stubsRunning,     setStubsRunning]     = useState(false)
  const [isServerStarting, setIsServerStarting] = useState(false)
  const [isServerStopping, setIsServerStopping] = useState(false)
  const [_startingMaps,    setStartingMaps]     = useState<Set<number>>(new Set())
  const [_stoppingMaps,    setStoppingMaps]     = useState<Set<number>>(new Set())

  const { onDemandEnabled, onDemandMaps, autoShutdownMin, clusterStartDelaySec, recordModsActive } = useBackupStore()

  const maps = useMemo(
    () => config?.cluster_maps?.length ? config.cluster_maps : ['TheIsland_WP'],
    [config?.cluster_maps]
  )

  // Placeholder statuses until first poll
  useEffect(() => {
    if (!config) return
    setMapStatuses(
      maps.map((map_id, i) => ({
        map_index: i,
        map_id,
        map_label: map_id.trimEnd().replace(/_WP$/, '').replace(/_/g, ' '),
        running: false,
      }))
    )
  }, [config, maps])

  const refreshStatuses = useCallback(async () => {
    if (!config) return
    try {
      const statuses = await invoke<MapInstanceStatus[]>('get_cluster_instance_status', { config })
      setMapStatuses(statuses)
    } catch {
      /* ignore transient poll errors */
    }
  }, [config])

  const serverRunning = mapStatuses.some((s) => s.running)

  // ── Event-driven instance status with a slow safety fallback ───────────────
  useEffect(() => {
    if (!config) return
    let disposed = false
    let unlistenStatus: (() => void) | undefined
    let unlistenLifecycle: (() => void) | undefined
    let fallbackTimer: ReturnType<typeof setTimeout> | undefined
    const lastEventAt = { current: 0 }

    const onStatus = (event: { payload: ServerStatusEvent }) => {
      lastEventAt.current = Date.now()
      setMapStatuses(event.payload.maps)
      if (event.payload.running) setIsServerStopping(false)
    }
    const onLifecycle = (event: { payload: LifecycleEvent }) => {
      lastEventAt.current = Date.now()
      const phase = event.payload.phase
      setIsServerStarting(phase === 'starting')
      setIsServerStopping(phase === 'stopping')
      if (phase === 'crashed') setError('El proceso del servidor terminó inesperadamente.')
      if (phase === 'error') setError('El backend reportó un error del servidor.')
    }
    const armFallback = () => {
      if (disposed) return
      fallbackTimer = setTimeout(async () => {
        if (Date.now() - lastEventAt.current >= 35_000) await refreshStatuses()
        armFallback()
      }, 30_000)
    }

    void refreshStatuses()
    void listen<ServerStatusEvent>('server://status', onStatus).then((fn) => {
      if (disposed) fn()
      else unlistenStatus = fn
    }).catch(() => {})
    void listen<LifecycleEvent>('server://lifecycle', onLifecycle).then((fn) => {
      if (disposed) fn()
      else unlistenLifecycle = fn
    }).catch(() => {})
    armFallback()

    return () => {
      disposed = true
      if (fallbackTimer) clearTimeout(fallbackTimer)
      unlistenStatus?.()
      unlistenLifecycle?.()
    }
  }, [config, refreshStatuses, setError])

  const current = config

  // ── Start ────────────────────────────────────────────────────────────────────
  const handleStartServer = useCallback(async (mapIndex?: number, selected?: ServerConfig, startupId?: string) => {
    const config = selected ?? current
    if (!config || isServerStarting || isServerStopping) return
    const maps = config.cluster_maps?.length ? config.cluster_maps : ['TheIsland_WP']

    // Block start when offline — ARK servers cannot run without internet.
    // The operator can opt out in Options → General → Internet.
    const allowOffline = config.network?.allow_start_without_internet ?? false
    const connected = startupId ? await invoke<boolean>('check_internet') : online
    if (!connected && !allowOffline) {
      if (selected) throw Error('Sin conexión a internet. Revisa la red antes de iniciar.')
      setError('Sin conexión a internet.')
      return
    }
    if (!connected && allowOffline) {
      // Surface a one-shot info so the user knows they bypassed the guard.
      setError('⚠ Started without internet — ARK may fail to log into EOS/Steam servers until connection is restored.')
    }

    try {
      setIsServerStarting(true)
      setError(null)
      // Recheck the requested profile, never reuse a previous selection's status.
      const statuses = await invoke<MapInstanceStatus[]>('get_cluster_instance_status', { config })
      const stopped = maps.map((_, i) => i).filter(i =>
        (mapIndex === undefined || i === mapIndex) && !statuses.some(s => s.map_index === i && s.running))
      const dormant = (i: number) => mapIndex === undefined && onDemandEnabled && onDemandMaps.includes(maps[i])
      const toStart = stopped.filter(i => !dormant(i))
      const dormantIndices = stopped.filter(dormant)
      if (!stopped.length) return 'Los puertos de los mapas ya están en uso.'

      // ── Auto-update before start ────────────────────────────────────────
      // The Steam buildid must match before ARK can show up in the official
      // server browser. Compare against Steam once, and if a fresh build is
      // available, run SteamCMD before `start_server` actually fires.
      if (config.network?.auto_update_before_start && connected) {
        try {
          const info = await invoke<import('../types').ServerVersionInfo>('check_server_version', { config })
          if (info.needs_update) {
            logger.info(
              `Auto-update: local buildid=${info.local_buildid} < latest=${info.latest_buildid}. Running SteamCMD update…`
            )
            await invoke<string>('update_server', { config })
            logger.info('Auto-update finished')
          }
        } catch (err) {
          // Auto-update is best-effort — if SteamCMD is missing or can't
          // reach Steam, just keep going so the user isn't blocked.
          logger.warn('Auto-update check failed; continuing without update', err)
        }
      }

      // Each native launch path synchronizes and verifies its own mod set.
      setSaving(true)
      if (startupId) await invoke('save_config_for_profile', { id: startupId, config })
      else await invoke('save_config', { config })
      setSaving(false)

      for (const idx of dormantIndices) {
        await invoke('enable_on_demand', { config, mapIndex: idx, autoShutdownMin })
        setStubsRunning(true)
      }
      setStartingMaps(new Set(toStart))

      if (maps.length > 1 && toStart.length === maps.length) {
        await invoke('start_server', { config, clusterDelaySec: clusterStartDelaySec })
      } else {
        // Partial clusters must keep the original index for their port allocation.
        for (const [order, idx] of toStart.entries()) {
          if (order && clusterStartDelaySec) await new Promise(resolve => setTimeout(resolve, clusterStartDelaySec * 1000))
          await invoke('start_server_instance', { config, mapIndex: idx })
        }
      }
      recordModsActive(config.mods?.active_mods ?? [])
      if (!selected) await refreshStatuses()
      setError(null)
      return toStart.length ? 'Inicio solicitado. Verificando los puertos…' : 'Mapas preparados bajo demanda.'
    } catch (err) {
      setSaving(false)
      const msg = err instanceof Error ? err.message : String(err)
      logger.error('Failed to start server', err)
      if (selected) throw err
      setError(`Error al iniciar: ${msg}`)
    } finally {
      setStartingMaps(new Set())
      setIsServerStarting(false)
    }
  }, [
    current, isServerStarting, isServerStopping, online, onDemandEnabled, onDemandMaps, autoShutdownMin,
    clusterStartDelaySec, setSaving, setError, recordModsActive, refreshStatuses,
  ])

  // ── Stop ─────────────────────────────────────────────────────────────────────
  const handleStopServer = useCallback(async (mapIndex?: number) => {
    if (!config || isServerStopping || isServerStarting) return

    const runningIndices = mapStatuses.filter((s) => s.running).map((s) => s.map_index)
    const targetIndices: number[] = mapIndex !== undefined
      ? [mapIndex]
      : runningIndices

    if (targetIndices.length === 0 && !stubsRunning) return

    try {
      setIsServerStopping(true)
      setStoppingMaps(new Set(targetIndices))

      const failures: string[] = []
      for (const idx of targetIndices) {
        try {
          const msg = await invoke<string>('stop_server_instance', { config, mapIndex: idx })
          logger.info('Instance stop', msg)
        } catch (err) {
          failures.push(String(err))
        }
      }
      if (mapIndex === undefined && stubsRunning) {
        await invoke('disable_all_on_demand')
        setStubsRunning(false)
      }
      await refreshStatuses()
      setError(failures.length ? failures.join(' · ') : null)
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      logger.warn('handleStopServer error', err)
      setError(`Error al detener el servidor: ${msg}`)
    } finally {
      setStoppingMaps(new Set())
      setIsServerStopping(false)
    }
  }, [config, isServerStopping, isServerStarting, mapStatuses, setError, refreshStatuses, stubsRunning])

  return {
    serverRunning,
    stubsRunning,
    isServerStarting,
    isServerStopping,
    mapStatuses,
    handleStartServer,
    handleStopServer,
  }
}
