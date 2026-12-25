import { useEffect, useRef, useState } from 'react'
import { invoke } from '../services/tauri'
import { ARK_MAPS } from '../maps'
import type { ServerConfig, MapInstanceStatus } from '../types'
import '../styles/directory.css'

interface Profile { auto_start?: boolean, id: string, name: string }
interface Entry extends Profile { config?: ServerConfig, error?: string }

const mapName = (id: string) => ARK_MAPS.find(m => m.id === id)?.name ?? id
const mapsOf = (c: ServerConfig) => c.cluster_maps?.length ? c.cluster_maps : ['TheIsland_WP']
const load = (id: string) => invoke<ServerConfig>('load_config_for_profile', { id })

async function readEntry(profile: Profile): Promise<Entry> {
  try {
    return { ...profile, config: await load(profile.id) }
  } catch (err) {
    return { ...profile, error: String(err) }
  }
}

interface DirectoryProps {
  onOpen: (config: ServerConfig, name: string) => void
  onStart: (config: ServerConfig) => Promise<string | void>
  startupMessage: string
  starting: boolean
}

export default function ServerSwitcher({ onOpen, onStart, starting, startupMessage }: DirectoryProps) {
  const [message, notify] = useState('')
  const [status, setStatus] = useState<{ config: ServerConfig; count: number } | null>(null)
  const [entries, setEntries] = useState<Entry[]>([])
  const [active, setActive] = useState('')
  const [selected, select] = useState('')
  const [filter, setFilter] = useState('Todos')
  const [query, search] = useState('')
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const [action, setAction] = useState<'Agregar servidor' | 'Renombrar' | 'Eliminar'>('Agregar servidor')
  const [name, setName] = useState('')
  const [maps, setMaps] = useState<string[]>([])
  const [pve, setPve] = useState(true)
  const dialog = useRef<HTMLDialogElement>(null)

  async function run(task: () => Promise<void>) {
    setBusy(true)
    notify('')
    setError('')
    try { await task() }
    catch (err) { setError(String(err)) }
    finally { setBusy(false) }
  }

  async function refresh(preferred?: string) {
    const [profiles, current] = await Promise.all([
      invoke<Profile[]>('list_server_profiles'), invoke<string>('active_server_profile'),
    ])
    setEntries(await Promise.all(profiles.map(readEntry)))
    setActive(current)
    select(preferred ?? current)
    if (preferred) requestAnimationFrame(() => {
      document.querySelector('.sessions [aria-pressed=true]')?.scrollIntoView({ block: 'nearest' })
    })
  }

  useEffect(() => { void run(refresh) }, [])

  const visible = entries.filter(({ name, config }) => {
    const maps = config ? mapsOf(config) : []
    if (filter !== 'Todos' && (!config || (filter === 'Clústeres') !== (maps.length > 1))) return false
    return [name, config?.identification.session_name, ...maps.map(mapName)]
      .join(' ').toLowerCase().includes(query.trim().toLowerCase())
  })
  const row = visible.find(p => p.id === selected) ?? visible[0]
  const config = row?.config

  const occupied = status?.config === config ? status?.count : undefined
  const full = !!config && occupied === mapsOf(config).length
  useEffect(() => {
    if (!config || busy) return
    let stopped = false
    let timer: ReturnType<typeof setTimeout>
    async function poll() {
      if (!config || stopped) return
      try {
        if (!document.hidden) {
          const result = await invoke<MapInstanceStatus[]>('get_cluster_instance_status', { config })
          if (!stopped) setStatus({ config, count: result.filter(m => m.running).length })
        }
      } catch { if (!stopped) setStatus(null) }
      if (!stopped) timer = setTimeout(poll, 10000)
    }
    void poll()
    return () => { stopped = true; clearTimeout(timer) }
  }, [config, busy])

  async function activate(entry: Entry, next: ServerConfig) {
    if (entry.id !== active) {
      await invoke('set_active_server_profile', { id: entry.id })
      setActive(entry.id)
    }
    setEntries(list => list.map(p => p.id === entry.id ? { ...p, config: next } : p))
  }

  function launch() {
    if (!config || busy || starting) return
    void run(async () => {
      const next = await load(row.id)
      if (!next.identification.session_name.trim() || !next.identification.admin_password.trim()) {
        throw Error('Completa el nombre de sesión y la contraseña de administrador en Ver configuración → General.')
      }
      await activate(row, next)
      const result = await onStart(next)
      if (result) notify(row.name + ' · ' + result)
    })
  }

  function open(entry: Entry) {
    if (busy || starting || !entry.config) return
    void run(async () => {
      const next = await load(entry.id)
      await activate(entry, next)
      onOpen(next, entry.name)
    })
  }

  function show(kind: typeof action) {
    setError('')
    setAction(kind)
    setName(kind === 'Renombrar' ? row.name : '')
    setMaps(['TheIsland_WP'])
    setPve(true)
    dialog.current?.showModal()
  }

  async function submit() {
    let id = row?.id
    if (action === 'Agregar servidor') {
      const created = await invoke<Profile>('create_server_profile', { name: name.trim(), maps, pve })
      id = created.id
    } else if (action === 'Renombrar') {
      await invoke('rename_server_profile', { id, name: name.trim() })
    } else {
      await invoke('delete_server_profile', { id })
      id = active
    }
    dialog.current?.close()
    search('')
    setFilter('Todos')
    await refresh(id)
  }

  return (
    <main className="directory">
      <header>
        <strong>{entries.length} {entries.length === 1 ? 'perfil' : 'perfiles'}</strong>
        <nav aria-label="Tipo de perfil">
          {['Todos', 'Servidores', 'Clústeres'].map(label =>
            <button key={label} disabled={busy} aria-pressed={filter === label} onClick={() => { setFilter(label); notify(''); setError('') }}>{label}</button>)}
        </nav>
        <input type="search" placeholder="Buscar servidor o mapa" aria-label="Buscar servidor o mapa"
          disabled={busy} value={query} onChange={e => { search(e.target.value); notify(''); setError('') }} />
      </header>
      <div className="server-line headings">
        <span>Nombre del perfil</span><span>Mapa</span><span>Modo</span>
        <span>Cupos</span><span>Puerto base</span><span>Plataforma</span>
      </div>
      <div className="sessions">
        {visible.map(entry => {
          const c = entry.config
          const levels = c ? mapsOf(c) : []
          return (
            <button className="server-line" key={entry.id} aria-pressed={entry.id === row.id}
              disabled={busy} onClick={() => { select(entry.id); notify(''); setError('') }} onDoubleClick={() => open(entry)}>
              <span>{entry.name}{entry.id === active && <small>Activo</small>}</span>
              {c ? <>
                <span>{levels.length > 1 ? 'Clúster · ' + levels.length + ' mapas' : mapName(levels[0])}</span>
                <span>{c.gameplay.server_pve ? 'PvE' : 'PvP'}</span>
                <span>{c.gameplay.max_players}</span><span>{c.network.port}</span>
                <span>{c.network.server_platform}</span>
              </> : <span>Error de lectura</span>}
            </button>
          )
        })}
        {!visible.length && <p>{busy ? 'Cargando perfiles…' : entries.length ? 'Sin coincidencias' : 'No hay perfiles disponibles'}</p>}
      </div>
      {startupMessage && <p role="status">{startupMessage}</p>}
      {error && <p role="alert">{error}</p>}
      {message && !full && <p role="status">{message}</p>}
      {row?.error && <p role="alert">{row.error}</p>}
      {config && <section className="server-summary" aria-live="polite">
        <div><small>Sesión</small>{config.identification.session_name || 'Sin definir'}</div>
        <div><small>Mapas</small>{mapsOf(config).map(mapName).join(' · ')}</div>
        <div><small>Consulta</small>{config.network.query_port}</div>
        <div><small>RCON</small>{config.network.rcon_port}</div>
        <div><small>Mods</small>{config.mods.active_mods.length}</div>
        <div title="Cantidad de mapas con el puerto de juego o RCON ocupado"><small>Mapas detectados</small>{occupied ?? '—'} / {mapsOf(config).length}</div>
        <div><small>Dificultad</small>{config.gameplay.override_official_difficulty}</div>
        <label className="auto-launch"><input type="checkbox" checked={!!row.auto_start} disabled={busy || starting}
          onChange={event => {
            const enabled = event.currentTarget.checked
            void run(async () => {
              await invoke('set_profile_auto_start', { id: row.id, enabled })
              setEntries(all => all.map(p => p.id === row.id ? { ...p, auto_start: enabled } : p))
            })
          }} /> Iniciar con el gestor</label>
      </section>}
      <footer>
        <button disabled={busy || starting} onClick={() => show('Agregar servidor')}>＋ Agregar servidor</button>
        <button disabled={busy} onClick={() => void run(() => refresh(row?.id))}>Actualizar</button>
        <button disabled={busy || starting || !row} onClick={() => show('Renombrar')}>Renombrar</button>
        <button disabled={busy || starting || !row || row.id === active} title="Solo se pueden eliminar perfiles inactivos"
          onClick={() => show('Eliminar')}>Eliminar</button>
        <button className="configure" disabled={busy || starting || !config} onClick={() => open(row)}>Ver configuración ›</button>
        <button className="primary" disabled={busy || starting || !config || full} onClick={launch}>
          {starting ? 'Iniciando…' : full ? 'Puertos en uso' : config && mapsOf(config).length > 1 ? '▶ Iniciar clúster' : '▶ Iniciar servidor'}
        </button>
      </footer>
      <dialog ref={dialog} aria-label={action} onCancel={e => { if (busy) e.preventDefault() }}>
        <form onSubmit={e => { e.preventDefault(); void run(submit) }}>
          <h2>{action}</h2>
          {action === 'Eliminar' ? <p>Se eliminará la carpeta de configuración de «{row?.name}». Esta acción es irreversible.</p> :
            <label>Nombre del perfil<input required maxLength={80} value={name} onChange={e => setName(e.target.value)} /></label>}
          {action === 'Agregar servidor' && <>
            <label>Modo<select value={pve ? 'PvE' : 'PvP'} onChange={e => setPve(e.target.value === 'PvE')}>
              <option>PvE</option><option>PvP</option>
            </select></label>
            <fieldset>
              <legend>Selecciona varios mapas para crear un clúster</legend>
              {ARK_MAPS.map(m => <label key={m.id}>
                <input type="checkbox" checked={maps.includes(m.id)} onChange={e =>
                  setMaps(e.target.checked ? [...maps, m.id] : maps.filter(id => id !== m.id))} />
                {m.name}
              </label>)}
            </fieldset>
            <p>Revisa las rutas y los puertos del perfil antes de guardar ajustes o iniciar el servidor.</p>
          </>}
          {error && <p role="alert">{error}</p>}
          <footer>
            <button type="button" disabled={busy} onClick={() => dialog.current?.close()}>Cancelar</button>
            <button className="primary" disabled={busy || (action !== 'Eliminar' && !name.trim()) || !maps.length}>
              {action === 'Agregar servidor' ? 'Crear perfil' : action === 'Eliminar' ? 'Eliminar perfil' : 'Guardar'}
            </button>
          </footer>
        </form>
      </dialog>
    </main>
  )
}
