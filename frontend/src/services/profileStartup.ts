import { invoke } from './tauri'
import type { ServerConfig } from '../types'

export function mapSlot(id: string, index: number, fixed: boolean) {
  if (!fixed) return index
  let hash = 0x811c9dc5
  for (const byte of new TextEncoder().encode(id)) hash = Math.imul(hash ^ byte, 0x01000193) >>> 0
  return hash % 254
}

export function startupResources(config: ServerConfig) {
  const n = config.network
  const resources = [config.paths.server_dir, config.paths.game_ini_path, config.paths.gamesettings_ini_path]
    .filter(Boolean).map(path => path.trim().replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase())
  const maps = config.cluster_maps?.length ? config.cluster_maps : ['TheIsland_WP']
  maps.forEach((map, i) => {
    const slot = mapSlot(map, i, !!n.fixed_port_assignment_per_map)
    const game = n.port + 2 * slot
    resources.push('UDP ' + game, 'UDP ' + (game + 1), 'UDP ' + (n.query_port + slot), 'TCP ' + (n.rcon_port + slot))
  })
  return resources
}

export async function startProfiles(start: (index: undefined, config: ServerConfig, id: string) => Promise<string | void>) {
  const profiles = await invoke<{id: string, name: string}[]>('take_startup_profiles')
  const reserved = new Map<string, string>()
  const issues: string[] = []
  for (const { id, name } of profiles) {
    try {
      const config = await invoke<ServerConfig>('load_config_for_profile', { id })
      if (!config.identification.session_name.trim() || !config.identification.admin_password.trim()) {
        throw Error('Completa la sesión y la contraseña de administrador en General.')
      }
      const resources = startupResources(config)
      const conflict = resources.find(r => reserved.has(r))
      if (conflict) throw Error(conflict + ' ya reservado por ' + reserved.get(conflict))
      if (new Set(resources).size !== resources.length) throw Error('Hay puertos repetidos en el clúster.')
      // A partial launch can leave some maps running even if another map fails.
      resources.forEach(r => reserved.set(r, name))
      const result = await start(undefined, config, id)
      if (result?.includes('en uso')) issues.push(name + ' · ' + result)
    } catch (error) {
      issues.push(name + ' · ' + (error instanceof Error ? error.message : String(error)))
    }
  }
  return issues.join(' | ')
}
