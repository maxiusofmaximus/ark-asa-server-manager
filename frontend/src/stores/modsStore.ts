import { create } from 'zustand'
import { useEffect, useState } from 'react'
import { invoke } from '../services/tauri'

export interface CurseForgeMod {
  id: string
  name: string
  summary: string
  download_count: number
  categories: string[]
  logo_url: string | null
  slug: string
  client_only: boolean
  live: boolean
  date_modified?: string
}

export function projectUrl(id: string, slug?: string, files = false) {
  const base = 'https://www.curseforge.com/ark-survival-ascended/mods'
  return slug && /^[a-z0-9_-]+$/i.test(slug)
    ? base + '/' + slug + (files ? '/files/all' : '')
    : base + '?search=' + encodeURIComponent(id)
}

// Keep only current-session metadata. Credentials belong to the native keyring.
export const useModsStore = create<{ modCache: Record<string, CurseForgeMod> }>(() => ({ modCache: {} }))

export function remember(mods: CurseForgeMod[]) {
  useModsStore.setState(({ modCache }) => {
    const next = { ...modCache }
    for (const mod of mods) {
      const old = next[mod.id]
      if (old?.live && !mod.live) continue
      if (old?.date_modified && mod.date_modified && Date.parse(old.date_modified) > Date.parse(mod.date_modified)) continue
      next[mod.id] = mod
    }
    return { modCache: next }
  })
}

export function useModDetails(ids: string[]) {
  const modCache = useModsStore(s => s.modCache)
  const [loading, setLoading] = useState(false)
  const key = ids.join(',')
  useEffect(() => {
    let cancelled = false
    const pending = [...new Set(key.split(',').filter(Boolean))]
    async function refresh() {
      setLoading(true)
      while (!cancelled && pending.length) {
        await Promise.all(pending.splice(0, 5).map(async id => {
          try {
            const mod = await invoke<CurseForgeMod | null>('get_curseforge_mod_by_id', { modId: id })
            if (cancelled) return
            if (mod && mod.id === id) remember([mod])
            else useModsStore.setState(({ modCache }) => {
              const next = { ...modCache }
              delete next[id]
              return { modCache: next }
            })
          } catch { /* Keep the last successful lookup on transient errors. */ }
        }))
      }
      if (!cancelled) setLoading(false)
    }
    void refresh()
    return () => { cancelled = true }
  }, [key])
  return { modCache, loading }
}
