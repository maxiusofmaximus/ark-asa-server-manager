import type { PrimaryTab } from '../types'

export type Area = PrimaryTab | 'maps' | 'network'
const pages: [Area, string, string][] = [
  ['arks', 'General', 'M3 5h18v6H3zM3 14h18v6H3zM6 8h2M6 17h2'],
  ['maps', 'Mapas y clúster', 'M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2zM9 3v16M15 5v16'],
  ['network', 'Conexión', 'M9 3h6v6H9zM12 9v4M5 16v-3h14v3M2 16h6v5H2zM16 16h6v5h-6z'],
  ['game_rules', 'Reglas de juego', 'M4 6h16M4 12h16M4 18h16M9 3v6M16 9v6M7 15v6'],
  ['advanced', 'Avanzado', 'M12 2l9 5v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10'],
  ['mod_settings', 'Mods', 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 17h6M17 14v6'],
  ['engrams', 'Engramas', 'M3 4h5l4 2 4-2h5v15h-5l-4 2-4-2H3zM12 6v15'],
  ['analytics', 'Rendimiento', 'M3 3v18h18M6 16l5-6 4 3 6-8'],
]

export default function PrimaryNav({ area, change }: { area: Area | null; change: (a: Area) => void }) {
  return (
    <nav className="desk-nav" aria-label="Configuración">
      {pages.map(([id,label,path]) =>
        <button key={id} aria-current={area === id ? 'page' : undefined} onClick={() => change(id)}>
          <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
            <path d={path} />
          </svg>
          {label}
        </button>
      )}
    </nav>
  )
}
