import { useEffect, useState } from 'react'

export function usePage(count: number, size: number, resetKey = '') {
  const [cursor, move] = useState({ page: 0, key: resetKey })
  const pages = Math.max(1, Math.ceil(count / size))
  const page = cursor.key === resetKey ? Math.min(cursor.page, pages - 1) : 0
  if (cursor.key !== resetKey || cursor.page !== page) move({ page, key: resetKey })
  const start = page * size
  const go = (index: number) => move({ key: resetKey, page: Math.max(0, index) })
  const pager = pages > 1 && (
    <div className="page-picker">
      <button aria-label="Página anterior" disabled={!page} onClick={() => go(page - 1)}>‹</button>
      <span aria-live="polite">{page + 1} / {pages}</span>
      <button aria-label="Página siguiente" disabled={page + 1 === pages} onClick={() => go(page + 1)}>›</button>
    </div>
  )
  return { start, end: start + size, pager, go }
}

export function useViewportHeight() {
  const [height, set] = useState(window.innerHeight)
  useEffect(() => {
    const update = () => set(window.innerHeight)
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [])
  return height
}
