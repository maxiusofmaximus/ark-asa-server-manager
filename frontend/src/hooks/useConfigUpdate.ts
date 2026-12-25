import { useCallback } from 'react'
import { useConfigStore } from '../stores/configStore'
import type { ServerConfig } from '../types'

export function useConfigUpdate<K extends keyof ServerConfig>(section: K) {
  const update = useConfigStore(s => s.updateConfig)

  return useCallback(
    <F extends keyof ServerConfig[K]>(field: F, value: ServerConfig[K][F]) => {
      const config = useConfigStore.getState().config
      if (!config) return
      update({
        [section]: { ...config[section], [field]: value },
      })
    },
    [update, section]
  )
}
