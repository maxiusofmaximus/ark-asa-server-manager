import React from 'react'
import { useUiStore, type UiStore } from '../stores/uiStore'
import { useShallow } from 'zustand/react/shallow'
import type { GameRulesSubTab, AdvancedSubTab, ModSettingsSubTab, PrimaryTab } from '../types'

interface SubNavProps {
  primaryTab: PrimaryTab
}

const gameRulesTabs: { id: GameRulesSubTab; label: string }[] = [
  { id: 'player', label: 'Jugador' },
  { id: 'creature', label: 'Criaturas' },
  { id: 'structure', label: 'Estructuras' },
  { id: 'world', label: 'Mundo' },
  { id: 'rules', label: 'Partida' },
]

const advancedTabs: { id: AdvancedSubTab; label: string }[] = [
  { id: 'pve', label: 'PvE' },
  { id: 'pvp', label: 'PvP' },
  { id: 'world', label: 'Mundo y crianza' },
  { id: 'wild_dino', label: 'Salvajes' },
  { id: 'tamed_dino', label: 'Domados' },
  { id: 'player', label: 'Jugador' },
  { id: 'xp_multipliers', label: 'XP' },
  { id: 'misc', label: 'Otros' },
]

const modSettingsTabs: { id: ModSettingsSubTab; label: string }[] = [
  { id: 'active_mods', label: 'Activos' },
  { id: 'available_mods', label: 'Catálogo' },
]

function subTabClass(active: boolean): string {
  return active
    ? 'px-2 py-1.5 text-xs font-bold tracking-widest uppercase text-white bg-ark-secondary border border-ark-cyan/60 transition'
    : 'px-2 py-1.5 text-xs font-bold tracking-widest uppercase text-ark-cyan/55 hover:text-ark-cyan/80 transition'
}

function SubNavBar({ children }: { children: React.ReactNode }) {
  return (
    <div className="desk-subnav">
      <div className="flex gap-1">{children}</div>
    </div>
  )
}

export default function SubNav({ primaryTab }: SubNavProps) {
  const { gameRulesSubTab, setGameRulesSubTab, advancedSubTab, setAdvancedSubTab, modSettingsSubTab, setModSettingsSubTab } = useUiStore(
    useShallow((s: UiStore) => ({
      gameRulesSubTab: s.gameRulesSubTab, setGameRulesSubTab: s.setGameRulesSubTab,
      advancedSubTab: s.advancedSubTab, setAdvancedSubTab: s.setAdvancedSubTab,
      modSettingsSubTab: s.modSettingsSubTab, setModSettingsSubTab: s.setModSettingsSubTab,
    }))
  )

  if (primaryTab === 'game_rules') {
    return (
      <SubNavBar>
        {gameRulesTabs.map((tab) => (
          <button key={tab.id} onClick={() => setGameRulesSubTab(tab.id)} className={subTabClass(gameRulesSubTab === tab.id)}>
            {tab.label}
          </button>
        ))}
      </SubNavBar>
    )
  }

  if (primaryTab === 'advanced') {
    return (
      <SubNavBar>
        {advancedTabs.map((tab) => (
          <button key={tab.id} onClick={() => setAdvancedSubTab(tab.id)} className={subTabClass(advancedSubTab === tab.id)}>
            {tab.label}
          </button>
        ))}
      </SubNavBar>
    )
  }

  if (primaryTab === 'mod_settings') {
    return (
      <SubNavBar>
        {modSettingsTabs.map((tab) => (
          <button key={tab.id} onClick={() => setModSettingsSubTab(tab.id)} className={subTabClass(modSettingsSubTab === tab.id)}>
            {tab.label}
          </button>
        ))}
      </SubNavBar>
    )
  }

  return null
}
