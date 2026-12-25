import { mapSlot } from '../../services/profileStartup'
import { usePage, useViewportHeight } from '../../components/Pager'
import useGeneralRows from './useGeneralRows'
import { useConfigStore, type ConfigStore } from '../../stores/configStore'
import { useBackupStore, type BackupStore } from '../../stores/backupStore'
import { useShallow } from 'zustand/react/shallow'
import ConnectionManager from './ConnectionManager'
import FriendContacts from './FriendContacts'
import type { ServerConfig } from '../../types'
import { useI18n } from '../../i18n/useI18n'

import { ARK_MAPS, type ArkMap } from '../../maps'

interface ArksTabProps {
  config: ServerConfig
  section: string
}

const DLC_LABEL: Record<ArkMap['dlc'], string> = {
  base: 'BASE',
  free: 'FREE',
  paid: 'DLC',
}


export default function ArksTab({ config, section }: ArksTabProps) {
  const update = useConfigStore(useShallow((s: ConfigStore) => s.updateConfig))
  const { onDemandEnabled, onDemandMaps, toggleOnDemandMap, autoShutdownMin, setAutoShutdownMin } = useBackupStore(
    useShallow((s: BackupStore) => ({
      onDemandEnabled: s.onDemandEnabled, onDemandMaps: s.onDemandMaps,
      toggleOnDemandMap: s.toggleOnDemandMap, autoShutdownMin: s.autoShutdownMin,
      setAutoShutdownMin: s.setAutoShutdownMin,
    }))
  )
  const { tk } = useI18n()


  const selectedMaps: string[] = config.cluster_maps?.length
    ? config.cluster_maps
    : ['TheIsland_WP']

  const handleToggleMap = (mapId: string) => {
    const isSelected = selectedMaps.includes(mapId)
    if (isSelected) {
      // Cannot deselect the last map
      if (selectedMaps.length === 1) return
      update({ cluster_maps: selectedMaps.filter((m) => m !== mapId) })
    } else {
      update({ cluster_maps: [...selectedMaps, mapId] })
    }
  }

  const isCluster = selectedMaps.length > 1

  const rows = useGeneralRows(config)
  const height = useViewportHeight()
  const { start, end, pager } = usePage(selectedMaps.length, Math.max(2, Math.floor((height - 436) / 48)))
  if (section === 'network') return (
    <div className="connection-workspace">
      <ConnectionManager config={config} />
      <FriendContacts />
    </div>
  )
  if (section === 'maps') return (
    <div className="map-workspace">
      <section className="desk-card map-options">
          {/* Header */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-ark-cyan/70 text-xs font-bold tracking-widest uppercase">
                {isCluster ? tk('cluster_maps', 'Map Cluster') : tk('server_map', 'Server Map')}
              </span>
              {isCluster && (
                <span
                  className="text-[9px] font-bold tracking-widest px-1.5 py-0.5 rounded"
                  style={{ background: 'rgba(0,200,255,0.15)', color: 'rgba(0,200,255,0.9)', border: '1px solid rgba(0,200,255,0.35)' }}
                >
                  {tk('n_instances', '{{count}} INSTANCES').replace('{{count}}', String(selectedMaps.length))}
                </span>
              )}
            </div>
            <span className="text-ark-cyan/30 text-[10px]">
              {isCluster ? tk('click_to_add_remove', 'click to add/remove') : selectedMaps[0]}
            </span>
          </div>

          {/* Map grid */}
          <div className="grid grid-cols-3 gap-2">
            {ARK_MAPS.map((m) => {
              const idx = selectedMaps.indexOf(m.id)
              const isSelected = idx !== -1
              return (
                <button
                  key={m.id}
                  onClick={() => handleToggleMap(m.id)}
                  className="relative rounded-md p-2.5 text-left transition-all duration-150 focus:outline-none"
                  style={{
                    background: isSelected ? `${m.color}18` : 'rgba(255,255,255,0.03)',
                    border: isSelected ? `1px solid ${m.color}80` : '1px solid rgba(255,255,255,0.08)',
                    boxShadow: isSelected ? `0 0 10px ${m.color}30` : 'none',
                  }}
                >
                  {/* Top accent bar */}
                  <div
                    className="absolute top-0 left-0 right-0 h-0.5 rounded-t-md"
                    style={{ background: isSelected ? m.color : 'transparent' }}
                  />

                  <div className="flex flex-col gap-1">
                    <span
                      className="text-[10px] font-bold tracking-widest"
                      style={{ color: isSelected ? m.color : 'rgba(255,255,255,0.25)' }}
                    >
                      {DLC_LABEL[m.dlc]}
                    </span>
                    <span
                      className="text-xs font-semibold leading-tight"
                      style={{ color: isSelected ? 'rgba(255,255,255,0.95)' : 'rgba(255,255,255,0.55)' }}
                    >
                      {m.name}
                    </span>
                  </div>

                  {/* Badge: dot for single, number for cluster */}
                  {isSelected && (
                    <div
                      className="absolute top-1.5 right-1.5 flex items-center justify-center rounded-full text-[9px] font-bold"
                      style={{
                        background: m.color,
                        color: '#000',
                        width: isCluster ? '1.1rem' : '0.45rem',
                        height: isCluster ? '1.1rem' : '0.45rem',
                      }}
                    >
                      {isCluster ? idx + 1 : ''}
                    </div>
                  )}
                </button>
              )
            })}
          </div>

      </section>
      <section className="desk-card">
        <h3>Puertos por mapa {pager}</h3>
            <div className="mt-1 rounded-md overflow-hidden" style={{ border: '1px solid rgba(0,200,255,0.15)' }}>
              {/* ── Status line: subtle hint, points operator to Options for the toggle ── */}
              <div
                className="px-2 py-1 text-[10px] flex items-center gap-2"
                style={{
                  background: (config.network?.fixed_port_assignment_per_map ?? false)
                    ? 'rgba(251,191,36,0.05)'
                    : 'rgba(74,222,128,0.05)',
                  borderBottom: '1px solid rgba(255,255,255,0.05)',
                }}
              >
                <span style={{
                  color: (config.network?.fixed_port_assignment_per_map ?? false)
                    ? 'rgba(251,191,36,0.8)'
                    : 'rgba(74,222,128,0.8)',
                }}>
                  {(config.network?.fixed_port_assignment_per_map ?? false)
                    ? `⚠️ ${tk('cluster_mode_hash', 'Hash-slot mode (FNV-1a) — ports NOT consecutive. Toggle in Options → Server Cluster.')}`
                    : `✅ ${tk('cluster_mode_consecutive', 'Consecutive ports per ARK ASA guide: Game 2× stride (7777/7779/7781), Peer = Game+1, Query +1, RCON +1')}`}
                </span>
              </div>

              {/* Header — fully fluid grid (fr units only, no fixed rem) */}
              <div
                className="grid text-[10px] font-bold tracking-widest px-2 py-1.5 gap-1"
                style={{ gridTemplateColumns: 'minmax(0,1.4fr) minmax(0,2.2rem) repeat(4, minmax(0,1fr)) minmax(0,4.5rem)', background: 'rgba(0,200,255,0.08)', color: 'rgba(0,200,255,0.55)' }}
              >
                <span>{tk('map_col', 'MAP')}</span>
                <span className="text-center">#</span>
                <span className="text-right">PEER</span>
                <span className="text-right">GAME</span>
                <span className="text-right">QUERY</span>
                <span className="text-right">RCON</span>
                <span className="text-right">{tk('mode_col', 'MODE')}</span>
              </div>

              {selectedMaps.slice(start, end).map((mapId, index) => {
                const i = start + index
                const mapInfo   = ARK_MAPS.find((m) => m.id === mapId)
                const fixed     = config.network?.fixed_port_assignment_per_map ?? false;
                const baseGame  = config.network?.port       ?? 7777;
                const baseQuery = config.network?.query_port ?? 27015;
                const baseRcon  = config.network?.rcon_port  ?? 27020;
                const slot      = mapSlot(mapId, i, fixed);
                const gamePort  = baseGame  + slot * 2;
                const peerPort  = gamePort + 1;
                const queryPort = baseQuery + slot;
                const rconPort  = baseRcon  + slot;
                const baseName  = config.identification?.session_name || tk('server_label', 'Server')
                const mapLabel  = mapId.replace(/_WP$/, '')
                const sessionName = i === 0 ? baseName : `${baseName} · ${mapLabel}`
                const isDormant = onDemandEnabled && onDemandMaps.includes(mapId)

                return (
                  <div key={mapId} style={{ borderTop: '1px solid rgba(255,255,255,0.05)' }}>
                    {/* Session name shown in browser */}
                    <div className="px-2 pt-1 text-[10px] truncate" style={{ color: 'rgba(255,255,255,0.35)' }}>
                      {tk('browser_name', 'Browser name')}:{' '}
                      <span className="font-mono" style={{ color: mapInfo?.color ?? '#aaa' }}>
                        {isDormant ? `${sessionName} [${tk('dormant_label', '💤 DORMANT').replace('💤 ', '')}]` : sessionName}
                      </span>
                    </div>
                    <div
                      className="grid items-center px-2 pb-1 text-[10px] sm:text-[11px] gap-1"
                      style={{ gridTemplateColumns: 'minmax(0,1.4fr) minmax(0,2.2rem) repeat(4, minmax(0,1fr)) minmax(0,4.5rem)', color: 'rgba(255,255,255,0.7)' }}
                    >
                      <span className="truncate" style={{ color: mapInfo?.color ?? '#fff' }}>{mapInfo?.name ?? mapId}</span>
                      <span className="text-center font-bold" style={{ color: mapInfo?.color ?? '#fff' }}>{i + 1}</span>
                      <span className="text-right font-mono text-ark-cyan/70" title={tk('peer_port_hint', 'ARK ASA: Steam/EOS P2P, always Game+1')}>{peerPort}</span>
                      <span className="text-right font-mono text-ark-cyan" title={tk('game_port_hint', 'Primary UDP game port — `open IP` lands here')}>{gamePort}</span>
                      <span className="text-right font-mono text-ark-cyan/70">{queryPort}</span>
                      <span className="text-right font-mono text-ark-cyan/70">{rconPort}</span>
                      {/* On-demand toggle — only shown when feature is enabled */}
                      <div className="flex justify-end">
                        {onDemandEnabled ? (
                          <button
                            onClick={() => toggleOnDemandMap(mapId)}
                            title={isDormant ? tk('dormant_mode_hint', 'Sleep mode: starts on connect') : tk('active_mode_hint', 'Always-on mode')}
                            className="flex items-center gap-1 text-[9px] font-bold tracking-wider px-1.5 py-0.5 rounded transition-all whitespace-nowrap"
                            style={isDormant ? {
                              background: 'rgba(99,102,241,0.2)',
                              color: 'rgba(165,180,252,0.9)',
                              border: '1px solid rgba(99,102,241,0.4)',
                              animation: 'pulse-dormant 3s ease-in-out infinite',
                            } : {
                              background: 'rgba(0,212,255,0.15)',
                              color: 'rgba(0,212,255,0.95)',
                              border: '1px solid rgba(0,212,255,0.4)',
                              boxShadow: '0 0 8px rgba(0,212,255,0.15)',
                            }}
                          >
                            {isDormant ? tk('dormant_label', '💤 DORMANT') : tk('active_label', '⚡ ACTIVE')}
                          </button>
                        ) : (
                          <span className="text-[9px] font-bold tracking-wider px-1.5 py-0.5 whitespace-nowrap" style={{ color: 'rgba(255,255,255,0.15)' }}>
                            {tk('active_label', '⚡ ACTIVE')}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })}

              {/* Auto-shutdown setting (only shown when feature is enabled and any map is dormant) */}
              {onDemandEnabled && onDemandMaps.some((m) => selectedMaps.includes(m)) && (
                <div
                  className="px-3 py-2 flex items-center gap-3"
                  style={{ borderTop: '1px solid rgba(99,102,241,0.2)', background: 'rgba(99,102,241,0.05)' }}
                >
                  <span className="text-[10px] font-bold tracking-widest" style={{ color: 'rgba(165,180,252,0.7)' }}>
                    {tk('auto_shutdown_after', '🌙 AUTO-SHUTDOWN AFTER')}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min={0}
                      max={1440}
                      value={autoShutdownMin}
                      onChange={(e) => setAutoShutdownMin(Math.max(0, parseInt(e.target.value) || 0))}
                      className="w-16 bg-transparent border border-ark-cyan/30 text-ark-cyan/90 text-xs px-2 py-0.5 rounded focus:outline-none focus:border-ark-cyan/70 text-center font-mono"
                    />
                    <span className="text-[10px]" style={{ color: 'rgba(165,180,252,0.5)' }}>{tk('min_empty', 'min empty (0 = never)')}</span>
                  </div>
                </div>
              )}

              <div
                className="px-3 py-1.5 text-[10px]"
                style={{ borderTop: '1px solid rgba(255,255,255,0.05)', color: 'rgba(0,200,255,0.4)' }}
              >
                {tk('cluster_travel_hint', 'Players travel between servers from obelisks / game terminals.')}
                {onDemandEnabled && onDemandMaps.some((m) => selectedMaps.includes(m)) && (
                  <span style={{ color: 'rgba(165,180,252,0.55)' }}>
                    {' '}· {tk('dormant_browser_hint', 'DORMANT maps appear in the browser but start ARK only on connect.')}
                  </span>
                )}
              </div>
            </div>

      </section>
    </div>
  )
  return (
    <div className="general-workspace">
      <section className="desk-card">
        <h3>Identidad y acceso</h3>
        {rows.slice(0, 5)}
      </section>
      <section className="desk-card">
        <h3>Red y modo de juego</h3>
        {rows.slice(5)}
        <div className="region-row" data-testid="arks-region-info" title={tk('region_info_tooltip', 'La región depende de la IP pública')}>
          Región <span>Automática</span>
        </div>
      </section>
    </div>
  )
}
