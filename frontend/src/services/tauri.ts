/**
 * Safe Tauri service that handles both dev and production modes
 */

import { logger } from './logger'

let invokeFunction: ((cmd: string, args?: any) => Promise<any>) | null = null
let isTauriAvailable = false

/**
 * Initialize Tauri invoke function
 * Handles both dev mode (mock) and production mode (real Tauri)
 */
export async function initializeTauri() {
  logger.info('Initializing Tauri connection...')

  // Check if we're in Tauri context by probing for __TAURI_INTERNALS__.
  // Note: __TAURI_INTERNALS__ is always injected by the Tauri runtime when
  // running inside the Tauri webview — it is independent of `withGlobalTauri`
  // (which only controls the optional `window.__TAURI__` global that exposes
  // Tauri APIs as a non-bundled import). We use __TAURI_INTERNALS__ because
  // we now use the @tauri-apps/api/* bundler imports exclusively and disabled
  // `withGlobalTauri` for a smaller, less-exposed attack surface.
  const isTauriContext = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window

  if (!isTauriContext) {
    logger.info('Not in Tauri context - using mock implementation')
    invokeFunction = createMockInvoke()
    isTauriAvailable = false
    return false
  }

  try {
    // We're in Tauri context, try to import the real invoke
    const { invoke } = await import('@tauri-apps/api/core')

    if (!invoke || typeof invoke !== 'function') {
      throw new Error('invoke is not a function')
    }

    logger.info('Tauri invoke loaded successfully')
    invokeFunction = invoke
    isTauriAvailable = true
    return true
  } catch (error) {
    logger.warn('Failed to load Tauri invoke, falling back to mock', error)
    logger.info('Running in dev mode - will use mock implementation')

    // Fallback for dev mode
    invokeFunction = createMockInvoke()
    isTauriAvailable = false
    return false
  }
}

/**
 * Create mock implementation for dev mode
 */
function createMockInvoke() {
  logger.info('Setting up mock Tauri invoke for development')

  const projects = [
    { id: '988797', name: 'Ark Omega Ascended', slug: 'ark-omega-ascended' },
    { id: '947033', name: 'Awesome Spyglass!', slug: 'awesomespyglass' },
    { id: '929420', name: 'Super Spyglass Plus', slug: 'super-spyglass-plus' },
    { id: '955131', name: 'Polymer Converter (Cross-Platform)', slug: 'polymer-converter' },
  ].map(m => ({ ...m, live: true, categories: [], summary: '', logo_url: null, download_count: 0 }))
  return async (command: string, args?: any) => {
    logger.debug(`Mock invoke called: ${command}`)

    // Mock responses for development
    const mocks: Record<string, any> = {
      // ── Config commands ───────────────────────────────────────────────────
      load_config_or_default: null, // resolved below after get_default_config is defined
      get_default_config: {
        cluster_maps: ['TheIsland_WP'],
        identification: {
          session_name: 'ARK Server',
          server_password: 'changeme',
          admin_password: 'changeme',
          server_message_of_the_day: 'Welcome to ARK!',
        },
        network: {
          port: 7777,
          query_port: 27015,
          rcon_port: 27020,
          server_platform: 'ALL',
          no_battleye: false,
          fixed_port_assignment_per_map: false,
          allow_start_without_internet: false,
          auto_update_before_start: true,
          cluster_failover_enabled: false,
          cluster_failover_timeout_sec: 60,
          server_ip: '',
        },
        gameplay: {
          server_pve: true,
          server_hardcore: false,
          max_players: 70,
          difficulty_offset: 2.0,
          override_official_difficulty: 4.6,
          dino_count_multiplier: 2.0,
          enable_pvp_gamma_bypass: false,
          disable_pvp_gamma: false,
          allow_third_person_player: true,
          allow_cryopod_nerf_removal: false,
          allow_speed_leveling: true,
          allow_flyer_speed_leveling: true,
          allow_unlimited_respecs: true,
          show_floating_damage_text: true,
          allow_hit_markers: true,
          server_crosshair: false,
          force_no_hud: false,
          proximity_chat: true,
          global_voice_chat: true,
          admin_logging: true,
          always_notify_player_left: false,
          dont_always_notify_player_joined: false,
          kick_idle_players_period: 3600,
        },
        multipliers: {
          xp_multiplier: 3.0,
          taming_speed_multiplier: 15.0,
          harvest_amount_multiplier: 8.0,
          harvest_health_multiplier: 3.0,
          player_damage_multiplier: 1.0,
          player_resistance_multiplier: 1.0,
          player_character_water_drain_multiplier: 1.0,
          player_character_food_drain_multiplier: 1.0,
          player_character_stamina_drain_multiplier: 1.0,
          player_character_health_recovery_multiplier: 1.0,
          dino_damage_multiplier: 1.0,
          dino_resistance_multiplier: 1.0,
          dino_character_health_multiplier: 1.0,
          dino_character_food_drain_multiplier: 1.0,
          dino_character_stamina_drain_multiplier: 1.0,
          structure_damage_multiplier: 1.0,
          structure_resistance_multiplier: 1.0,
          baby_mature_speed_multiplier: 40.0,
          baby_food_consumption_multiplier: 4.0,
          baby_cuddle_loss_multiplier: 0.07,
          baby_cuddle_interval_multiplier: 0.5,
          baby_cuddle_grace_period_multiplier: 1.0,
          baby_imprint_stat_scale_multiplier: 1.0,
          egg_hatch_speed_multiplier: 20.0,
          poops_interval_multiplier: 1.0,
          lay_egg_interval_multiplier: 5.04,
          mating_interval_multiplier: 2.98,
          crafting_skill_bonus_multiplier: 1.0,
          crafting_speed_multiplier: 3.0,
        },
        xp_multipliers: {
          generic_xp_multiplier: 1.0,
          kill_xp_multiplier: 1.0,
          harvest_xp_multiplier: 1.0,
          craft_xp_multiplier: 1.0,
          special_xp_multiplier: 1.0,
          explorer_note_xp_multiplier: 1.0,
          boss_kill_xp_multiplier: 1.0,
          alpha_kill_xp_multiplier: 1.0,
          wild_kill_xp_multiplier: 1.0,
          cave_kill_xp_multiplier: 1.0,
          tamed_kill_xp_multiplier: 1.0,
        },
        dino_wild_stats: {
          health: 1.0,
          stamina: 1.0,
          oxygen: 1.0,
          food: 1.0,
          water: 1.0,
          weight: 1.0,
          melee_damage: 1.0,
          speed: 1.0,
          fortitude: 1.0,
          torpidity: 1.0,
        },
        dino_tamed_stats: {
          per_level: {
            health: 0.2,
            stamina: 0.1,
            oxygen: 0.1,
            food: 0.1,
            water: 0.1,
            weight: 0.1,
            melee_damage: 0.1,
            speed: 0.1,
            fortitude: 0.1,
            torpidity: 0.1,
          },
          add_per_level: {
            health: 0.1,
            stamina: 0.05,
            oxygen: 0.05,
            food: 0.05,
            water: 0.05,
            weight: 0.05,
            melee_damage: 0.05,
            speed: 0.05,
            fortitude: 0.05,
            torpidity: 0.05,
          },
          affinity: {
            health: 1.0,
            stamina: 1.0,
            oxygen: 1.0,
            food: 1.0,
            water: 1.0,
            weight: 1.0,
            melee_damage: 1.0,
            speed: 1.0,
            fortitude: 1.0,
            torpidity: 1.0,
          },
        },
        player_stats: {
          health: 1.0,
          stamina: 1.0,
          oxygen: 1.0,
          food: 1.0,
          water: 1.0,
          weight: 1.0,
          melee_damage: 1.0,
          speed: 1.0,
          fortitude: 1.0,
          crafting_speed: 1.0,
          torpidity: 1.0,
        },
        mods: {
          active_mods: [],
          mod_config: {},
        },
        paths: {
          steam_cmd_dir: 'C:\\ASA\\steamcmd',
          server_dir: 'C:\\ASA\\server',
          backup_dir: 'C:\\ASA\\backups',
          game_ini_path: 'C:\\ASA\\server\\ShooterGame\\Saved\\Config\\WindowsServer\\Game.ini',
          gamesettings_ini_path: 'C:\\ASA\\server\\ShooterGame\\Saved\\Config\\WindowsServer\\GameUserSettings.ini',
        },
        performance: {
          max_structure_in_range: 10500,
          structure_prevention_radius: 1000.0,
          use_optimization: true,
          enable_debug_logging: false,
        },
        world: {
          day_cycle_speed_scale: 0.5,
          night_time_speed_scale: 1.46,
          day_time_speed_scale: 0.5,
          overall_damage_multiplier: 1.0,
          player_character_health_multiplier: 3.0,
          dino_character_health_multiplier: 1.0,
          global_spoiling_time_multiplier: 1.0,
          global_item_decomposition_time_multiplier: 1.0,
          global_corpse_decomposition_time_multiplier: 1.0,
          resource_no_replenish_radius_players: 1.0,
          resource_no_replenish_radius_structures: 1.0,
          resource_respawn_period_multiplier: 1.0,
          crop_growth_speed_multiplier: 1.0,
          crop_decay_speed_multiplier: 1.0,
          fuel_consumption_interval_multiplier: 1.0,
          force_reset_wild_dinos: false,
        },
        pve: {
          allow_cave_building: false,
          disable_structure_decay_pve: false,
          structure_decay_period_multiplier: 1.0,
          disable_dino_decay_pve: false,
          dino_decay_period_multiplier: 1.0,
          force_allow_cave_flyers: false,
          allow_flyer_carry: true,
          extra_structure_prevention_volumes: false,
          prevent_diseases: false,
          non_permanent_diseases: false,
          prevent_tribe_alliances: false,
          pve_allow_tribe_war: false,
          pve_allow_tribe_war_cancel: false,
        },
        pvp: {
          pvp_dino_decay: false,
          override_structure_platform_prevention: false,
          increase_pvp_respawn_interval: false,
          increase_pvp_respawn_interval_check_period: 0,
          increase_pvp_respawn_interval_multiplier: 1.0,
          increase_pvp_respawn_interval_base_amount: 0,
          pvp_zone_structure_damage_multiplier: 1.0,
          structure_damage_repair_cooldown: 0,
        },
        advanced: {
          allow_unlimited_respecs: true,
          allow_flyer_carry: true,
          allow_cryo_sick_pve: false,
          disable_structure_decay: false,
          enable_cave_flyers: true,
          no_survivor_downloads: false,
          no_dino_downloads: false,
          no_item_downloads: false,
          disable_dino_riding: false,
          disable_dino_taming: false,
          disable_default_dino_taming: false,
          max_tamed_dinos: 5000,
          allow_raid_dino_feeding: false,
          passive_defenses_damage_riderless_dinos: false,
          allow_platform_saddle_multi_floors: false,
          disable_photo_mode: false,
          photo_mode_range_limit: 16000,
          allow_custom_recipes: false,
          custom_recipe_effectiveness_multiplier: 1.0,
          custom_recipe_skill_multiplier: 1.0,
          supply_crate_loot_quality_multiplier: 1.0,
          fishing_loot_quality_multiplier: 1.0,
          platform_structure_limit: 128,
          limit_generators_num: 0,
          limit_generators_range: 15000.0,
          force_gacha_unhappy_in_caves: false,
          disable_friendly_fire: false,
          disable_structure_placement_collision: false,
          only_allow_specific_engrams: false,
          auto_unlock_engrams: [],
          custom_config: {},
          // AutoSavePeriodMinutes (15 = ARK official default). Operators
          // bump to 30 for fewer I/O spikes on big clusters, drop to 5
          // for tighter crash-recovery. UI bound in Opciones → Mundo.
          auto_save_period_minutes: 15,
          // Global stack size scalar — 1.0 keeps stock stacks; 2.0 doubles
          // them globally. Per-item overrides go in item_stack_overrides.
          item_stack_size_multiplier: 1,
          // Per-item ABSOLUTE stack overrides (written as
          // ConfigOverrideItemMaxQuantity=bIgnoreMultiplier=True). Empty by
          // default. Operators add entries from Opciones → Inventario.
          item_stack_overrides: {},
        },
        // Marketplace install set. Operators begin with an empty set;
        // PluginsTab exposes catalog selection per entry. Feature-specific
        // controls are rendered by the owning screen (for example,
        // Tailscale lives in ARKS → Connection).
        installed_plugins: [],
      },
      server_status: {
        running: false,
        process_id: null,
        uptime_seconds: 0,
      },
      get_server_logs: ['[INFO] Mock server started', '[WARN] Mock warning'],
      get_server_metrics: { cpu: 5, memory: 256, fps: 60 },
      check_internet: true,
      start_ping: null,
      stop_ping: null,
      // ── Version sync (mock) ──────────────────────────────────────────────
      check_server_version: {
        local_buildid: 8822334,
        latest_buildid: 8822334,
        needs_update: false,
        server_dir: 'C:\\ASA\\server',
      },
      update_server: 'Update OK (mock)',
      detect_ips: { public_ip: '181.237.12.34', tailscale_ip: '100.71.59.101', local_ip: '192.168.1.100' },
      open_external_url: null,
      set_minimize_to_tray: null,
      windows_startup: ({ enabled }: { enabled: boolean | null }) => {
        if (typeof enabled === 'boolean') localStorage.setItem('asa-preview-startup', String(enabled))
        return localStorage.getItem('asa-preview-startup') !== 'false'
      },
      quit_app: null,
      enable_on_demand: null,
      disable_on_demand: null,
      disable_all_on_demand: null,
      get_on_demand_status: () => [],
      // ── CurseForge commands ───────────────────────────────────────────────
      get_curseforge_api_key: '',
      set_curseforge_api_key: null,
      clear_mods_cache: null,
      check_mods_available: () => [],
      sync_managed_mods: () => 'Vista previa · Sin descargas ni instalación.',
      inspect_local_mods: () => 'Vista previa · El análisis requiere la aplicación de Windows.',
      get_curseforge_mod_by_id: (args: any) => projects.find(m => m.id === args?.modId) ?? null,
      fetch_curseforge_mods: (args: any) => {
        const q = (args?.searchFilter ?? '').toLowerCase()
        const mods = projects.filter(m => args?.slug ? m.slug === args.slug : m.id === q || m.name.toLowerCase().includes(q))
        return { mods: mods.map(m => ({ ...m, live: true })), total_count: mods.length }
      },
    }

    // Keep the browser preview isolated from the native registry.
    const key = 'ark-preview-profiles'
    const registry = JSON.parse(localStorage.getItem(key) || 'null') ?? {
      active: 'default', configs: {},
      profiles: [{ id: 'default', name: 'Servidor principal', config_path: '', created_at_unix: 0 }],
    }
    const persist = () => { localStorage.setItem(key, JSON.stringify(registry)); return null }
    mocks.list_server_profiles = () => registry.profiles
    mocks.take_startup_profiles = () => registry.profiles.filter((p: { auto_start?: boolean }) => p.auto_start)
    mocks.set_profile_auto_start = ({ id, enabled }: { id: string, enabled: boolean }) => {
      registry.profiles.find((p: { id: string }) => p.id === id).auto_start = enabled
      return persist()
    }
    mocks.active_server_profile = () => registry.active
    mocks.set_active_server_profile = ({ id }: { id: string }) => {
      registry.active = id
      return persist()
    }
    mocks.create_server_profile = ({ name, maps, pve }: { name: string, maps: string[], pve: boolean }) => {
      const profile = { id: crypto.randomUUID(), name, config_path: '', created_at_unix: Date.now() / 1000 }
      const config = structuredClone(mocks.get_default_config)
      config.identification.session_name = name
      config.cluster_maps = maps
      config.gameplay.server_pve = pve
      registry.configs[profile.id] = config
      registry.profiles.push(profile)
      persist()
      return profile
    }
    mocks.rename_server_profile = ({ id, name }: { id: string, name: string }) => {
      registry.profiles.find((p: { id: string }) => p.id === id).name = name
      return persist()
    }
    mocks.delete_server_profile = ({ id }: { id: string }) => {
      registry.profiles = registry.profiles.filter((p: { id: string }) => p.id !== id)
      delete registry.configs[id]
      return persist()
    }
    mocks.server_profile_config_path = () => '/dev/null/server-config.toml'
    mocks.load_config_or_default = mocks.load_config_for_profile =
      ({ id = registry.active } = {}) => registry.configs[id] ?? mocks.get_default_config
    mocks.save_config = mocks.save_config_for_profile =
      ({ id = registry.active, config }: { id?: string, config: unknown }) => {
        registry.configs[id] = config
        return persist()
      }

    // ── Analytics (dev mocks) ────────────────────────────────────────────────
    mocks['get_server_metrics'] = () => ({
      running: running.length > 0, process_id: null, image_name: 'ArkAscendedServer.exe',
      memory_mb: null, fps: null, udp_conns: null,
      session_name: 'ARK Server', max_players: 70, mods_count: 0, maps_total: 1,
      game_port: 7777, query_port: 27015, rcon_port: 27020,
      server_platform: 'ALL', server_dir: 'C:\\ASA\\server',
      timestamp_ms: Date.now(),
    })
    // Browser preview simulates instance state without starting any processes.
    const running: string[] = registry.running?.[registry.active] ?? []
    mocks.get_cluster_instance_status = ({ config }: { config: { cluster_maps: string[], identification: {session_name: string} } }) => {
      const id = Object.keys(registry.configs).find(key =>
        registry.configs[key].identification.session_name === config.identification.session_name) ?? 'default'
      const instances: string[] = registry.running?.[id] ?? []
      return config.cluster_maps.map((map_id, map_index) => ({
        map_index, map_id, map_label: map_id.replace('_WP', ''), running: instances.includes(map_id),
      }))
    }
    for (const cmd of ['start_server', 'start_server_instance', 'stop_server', 'stop_server_instance']) {
      mocks[cmd] = ({ config, mapIndex }: { config: { cluster_maps: string[], identification: {session_name: string} }, mapIndex?: number }) => {
        const targets = mapIndex === undefined ? config.cluster_maps : [config.cluster_maps[mapIndex]]
        registry.running ??= {}
        const id = Object.keys(registry.configs).find(key =>
          registry.configs[key].identification.session_name === config.identification.session_name) ?? registry.active
        const running: string[] = registry.running[id] ?? []
        registry.running[id] = cmd.startsWith('start')
          ? [...new Set([...running, ...targets])] : running.filter(m => !targets.includes(m))
        return persist()
      }
    }

    // ── Database adapter (P5 dev mocks) ──────────────────────────────────────
    mocks.list_hosting_providers = () => [{key:'selfhosted', label:'Equipo propio'}]
    mocks.list_plugin_catalog = () => []
    mocks.list_connection_plugins = () => []
    mocks.list_model_plugins = () => []
    mocks['list_database_backends'] = () => ([
      { key: 'sqlite', label: 'SQLite (local)', local: true, implemented: true, note: 'Default · zero-config · local file, no network' },
    ])
    mocks['get_database_config'] = () => ({ backend: 'sqlite', url: 'ark-config.db', api_key: '', schema: 'public', table: 'command_log' })
    mocks['save_database_config'] = () => ({ backend: 'sqlite', ready: true, detail: 'default' })
    mocks['database_status'] = () => ({ backend: 'sqlite', ready: true, detail: 'default' })

    // Backup mocks
    mocks['backup_saves'] = () => `ark_backup_TheIsland_WP_${new Date().toISOString().replace(/[:.]/g, '').slice(0, 15)}.zip`
    mocks['read_server_log'] = () => [
      '[2026.06.13-10.00.01:000][  0]ARK Version: 39.12',
      '[2026.06.13-10.00.05:123][  0]Starting ArkGameMode...',
      '[2026.06.13-10.00.10:456][  1]Loaded mods: 9',
      '[2026.06.13-10.00.15:789][  2]Server ready on port 7777',
    ]
    mocks['start_gdrive_oauth'] = async () => ({ access_token: 'mock-access', refresh_token: 'mock-refresh' })
    mocks['start_onedrive_oauth'] = async () => ({ access_token: 'mock-access', refresh_token: 'mock-refresh' })
    mocks['test_s3_connection'] = async () => 'Conectado — HTTP 200 (mock)'
    mocks['refresh_gdrive_token'] = async () => 'mock-access-refreshed'
    mocks['refresh_onedrive_token'] = async () => 'mock-access-refreshed'
    mocks['list_cloud_backups'] = async () => [
      { key: 'ark_backup_TheIsland_WP_20260613_120000.zip', name: 'ark_backup_TheIsland_WP_20260613_120000.zip', size_bytes: 312_450_000, created_at: '2026-06-13T12:00:00Z' },
      { key: 'ark_backup_TheIsland_WP_20260612_080000.zip', name: 'ark_backup_TheIsland_WP_20260612_080000.zip', size_bytes: 298_100_000, created_at: '2026-06-12T08:00:00Z' },
      { key: 'ark_backup_TheIsland_WP_20260611_200000.zip', name: 'ark_backup_TheIsland_WP_20260611_200000.zip', size_bytes: 301_000_000, created_at: '2026-06-11T20:00:00Z' },
    ]
    mocks['parse_config_from_toml'] = async (_args: any) => {
      // In dev mode, return a copy of the current default config with some changes to demo the diff
      const base = mocks['get_default_config'] as any
      if (typeof base === 'object' && base !== null) {
        return {
          ...base,
          multipliers: { ...base.multipliers, xp_multiplier: 3, taming_speed_multiplier: 10 },
          gameplay: { ...base.gameplay, max_players: 30 },
        }
      }
      throw new Error('Mock parse failed')
    }

    const raw = mocks[command]
    // Support function mocks (for commands that vary by args)
    const response = typeof raw === 'function' ? raw(args) : raw
    if (response !== undefined) {
      logger.info(`Mock response for ${command}`)
      return response
    }

    // P9 / P15 — dev mode no longer returns a fake `{ mock: true, command }`
    // payload; it throws so a refactor that breaks the
    // `__TAURI_INTERNALS__` gate stops pretending to work. The repair
    // path is `pnpm run tauri:dev` (or run the bundled desktop app).
    throw new Error(
      `dev-mock-only: no mock implementation for command '${command}'. ` +
      `Run \`pnpm run tauri:dev\` (or use the bundled desktop app) ` +
      `so the real backend handles this invoke.`
    )
  }
}

/**
 * Invoke a Tauri command
 */
export async function invoke<T = any>(command: string, args?: any): Promise<T> {
  if (!invokeFunction) {
    throw new Error('Tauri not initialized. Call initializeTauri() first.')
  }

  logger.debug(`Invoking command: ${command}`)

  try {
    const result = await invokeFunction(command, args)
    logger.info(`Command ${command} succeeded`)
    return result
  } catch (error) {
    logger.error(`Command ${command} failed`, error)
    throw error
  }
}

/**
 * Check if running in Tauri
 */
export function isTauri(): boolean {
  return isTauriAvailable
}

/**
 * Get Tauri status for debugging
 */
export function getTauriStatus() {
  return {
    available: isTauriAvailable,
    initialized: invokeFunction !== null,
    mode: isTauriAvailable ? 'production' : 'development',
  }
}
