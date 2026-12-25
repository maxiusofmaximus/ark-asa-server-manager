import { useLayoutEffect, useRef, useState } from 'react'
import { useI18n } from '../../i18n/useI18n'

// A single document keeps selection, copy/paste and undo intact across pages.
export default function TextPages({ value, onChange, rows, placeholder, label }: {
  value: string; onChange: (value: string) => void; rows?: number; placeholder?: string; label?: string
}) {
  const editor = useRef<HTMLTextAreaElement>(null)
  const [layout, setLayout] = useState({ page: 0, last: 0, stride: 1 })
  const { tk } = useI18n()
  useLayoutEffect(() => {
    const el = editor.current!
    const measure = () => {
      const line = parseFloat(getComputedStyle(el).lineHeight)
      const stride = Math.max(1, Math.floor((el.clientHeight - 18) / line) - 1) * line
      const max = Math.max(0, el.scrollHeight - el.clientHeight)
      const last = Math.ceil(max / stride)
      const page = el.scrollTop >= max - 0.5 ? last : Math.floor(el.scrollTop / stride)
      setLayout(old => old.page === page && old.last === last && old.stride === stride ? old : { page, last, stride })
    }
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    el.addEventListener('scroll', measure)
    measure()
    return () => { observer.disconnect(); el.removeEventListener('scroll', measure) }
  }, [value])
  const go = (n: number) => { editor.current!.scrollTop = n * layout.stride }
  return <div className="text-pages" style={rows ? { height: Math.min(210, rows * 18 + 52) } : undefined}>
    <textarea ref={editor} value={value} aria-label={label || tk('raw_edit','Edit text')}
      onChange={e => onChange(e.target.value)} placeholder={placeholder} spellCheck={false} />
    {layout.last > 0 && <div className="page-picker">
      <button type="button" aria-label="Página anterior" disabled={!layout.page} onClick={() => go(layout.page - 1)}>‹</button>
      <span>{layout.page + 1} / {layout.last + 1}</span>
      <button type="button" aria-label="Página siguiente" disabled={layout.page >= layout.last} onClick={() => go(layout.page + 1)}>›</button>
    </div>}
  </div>
}
