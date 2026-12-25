import type { ReactElement } from 'react'
import { useI18n } from '../i18n/useI18n'
import { useUiStore } from '../stores/uiStore'
import type { ServerConfig } from '../types'
import { usePage, useViewportHeight } from './Pager'
import useGeneralRows from '../pages/arks/useGeneralRows'
import usePlayer from '../pages/game-rules/PlayerTab'
import useCreature from '../pages/game-rules/CreatureTab'
import useStructure from '../pages/game-rules/StructureTab'
import useWorld from '../pages/game-rules/WorldRulesTab'
import useRules from '../pages/game-rules/RulesTab'
import usePve from '../pages/advanced/PveTab'
import usePvp from '../pages/advanced/PvpTab'
import useWorldAdvanced from '../pages/advanced/WorldAdvancedTab'
import useWild from '../pages/advanced/WildDinoTab'
import useTamed from '../pages/advanced/TamedDinoTab'
import usePlayerStats from '../pages/advanced/PlayerStatsTab'
import useXp from '../pages/advanced/XpMultipliersTab'
import useMisc from '../pages/advanced/MiscTab'

const normalize = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[_-]/g, ' ')

type Row = ReactElement<{ label: string; testId?: string }>

// Keep the actual editors and search results backed by the same controls.
// Labels and identifiers are searchable. Credentials and values never are.
export default function SettingsPanel({ config, query }: { config: ServerConfig; query: string }) {
  const { t } = useI18n()
  const { primaryTab, gameRulesSubTab, advancedSubTab } = useUiStore()
  const props = { config }
  const groups: [string, string, Row[]][] = [
    ['arks', 'General', useGeneralRows(config)],
    ['game_rules.player', 'Jugador', usePlayer(props)],
    ['game_rules.creature', 'Criaturas', useCreature(props)],
    ['game_rules.structure', 'Estructuras', useStructure(props)],
    ['game_rules.world', 'Reglas del mundo', useWorld(props)],
    ['game_rules.rules', 'Partida', useRules(props)],
    ['advanced.pve', 'PvE', usePve(props)],
    ['advanced.pvp', 'PvP', usePvp(props)],
    ['advanced.world', 'Mundo y crianza', useWorldAdvanced(props)],
    ['advanced.wild_dino', 'Salvajes', useWild(props)],
    ['advanced.tamed_dino', 'Domados', useTamed(props)],
    ['advanced.player', 'Atributos del jugador', usePlayerStats(props)],
    ['advanced.xp_multipliers', 'Experiencia', useXp(props)],
    ['advanced.misc', 'Otros', useMisc(props)],
  ]
  const selected = primaryTab + '.' + (primaryTab === 'game_rules' ? gameRulesSubTab : advancedSubTab)
  const words = normalize(query.trim()).split(/\s+/)
  const items = groups.flatMap(([id, title, rows]) => {
    if (!query && id !== selected) return []
    return rows.flatMap(row => {
      const { label, testId } = row.props
      const text = normalize([label, t(label), testId, id.replace('.', ' '), ...normalize(title).split(' ').filter(word => words.includes(word))].join(' '))
      return words.every(word => text.includes(word)) ? [{ id, title, row }] : []
    })
  })
  const tall = items.some(item => item.id === 'advanced.tamed_dino')
  const height = useViewportHeight()
  const perColumn = Math.max(2, Math.floor((height - (query ? 262 : 302)) / (tall ? 68 : query ? 63 : 50)))
  const { start, end, pager } = usePage(items.length, perColumn * (tall ? 1 : 2), query || selected)
  const shown = items.slice(start, end)
  return (
    <section className="desk-card result-panel">
      <h3>{query ? 'Resultados' : items[0]?.title} · {items.length} {pager}</h3>
      {!items.length && <p className="p-6">Sin resultados. Busca por nombre en español o inglés, por ejemplo «doma» o «taming».</p>}
      <div className={'settings-grid' + (tall ? ' single' : '')}>
        {shown.map(({ id, title, row }) => (
          <div className="setting-cell" key={id + '/' + row.key}>
            {query && <small>{title}</small>}
            {row}
          </div>
        ))}
      </div>
    </section>
  )
}
