import React from 'react'
import TripleStatRow from '../../components/TripleStatRow'
import { useConfigUpdate } from '../../hooks/useConfigUpdate'
import type { ServerConfig } from '../../types'

interface TamedDinoTabProps {
  config: ServerConfig
}

const statLabels = ['Health', 'Stamina', 'Oxygen', 'Food', 'Water', 'Weight', 'Melee Damage', 'Speed', 'Fortitude', 'Torpidity']
const statKeys = ['health', 'stamina', 'oxygen', 'food', 'water', 'weight', 'melee_damage', 'speed', 'fortitude', 'torpidity'] as const

export default function useTamedDinoTab({ config }: TamedDinoTabProps) {
  const updateDinoStats = useConfigUpdate('dino_tamed_stats')
  const stats = config.dino_tamed_stats

  return statLabels.map((label, i) => {
    const key = statKeys[i]
    return (
      <TripleStatRow
        key={i}
        label={label}
        perLevel={stats.per_level[key]}
        addPerLevel={stats.add_per_level[key]}
        affinity={stats.affinity[key]}
        onPerLevelChange={(v) => updateDinoStats('per_level', { ...stats.per_level, [key]: v })}
        onAddPerLevelChange={(v) => updateDinoStats('add_per_level', { ...stats.add_per_level, [key]: v })}
        onAffinityChange={(v) => updateDinoStats('affinity', { ...stats.affinity, [key]: v })}
      />
    )
  })
}
