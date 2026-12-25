export interface ArkMap {
  id: string
  name: string
  dlc: 'free' | 'paid' | 'base'
  color: string
}

export const ARK_MAPS: ArkMap[] = [
  { id: 'TheIsland_WP',     name: 'The Island',      dlc: 'base', color: '#22c55e' },
  { id: 'TheCenter_WP',     name: 'The Center',      dlc: 'free', color: '#3b82f6' },
  { id: 'ScorchedEarth_WP', name: 'Scorched Earth',  dlc: 'paid', color: '#f97316' },
  { id: 'Aberration_WP',    name: 'Aberration',      dlc: 'paid', color: '#a855f7' },
  { id: 'Extinction_WP',    name: 'Extinction',      dlc: 'paid', color: '#ef4444' },
  { id: 'Ragnarok_WP',      name: 'Ragnarok',        dlc: 'free', color: '#0ea5e9' },
  { id: 'CrystalIsles_WP',  name: 'Crystal Isles',  dlc: 'free', color: '#06b6d4' },
  { id: 'Gen1_WP',          name: 'Genesis Part 1',  dlc: 'paid', color: '#8b5cf6' },
  { id: 'Gen2_WP',          name: 'Genesis Part 2',  dlc: 'paid', color: '#ec4899' },
  { id: 'LostIsland_WP',    name: 'Lost Island',     dlc: 'free', color: '#14b8a6' },
  { id: 'Fjordur_WP',       name: 'Fjordur',         dlc: 'free', color: '#6366f1' },
]
