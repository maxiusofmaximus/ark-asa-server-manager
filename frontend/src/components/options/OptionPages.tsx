import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { usePage } from '../Pager'

// The browser flows complete controls into consecutive columns. Keeping them
// mounted preserves drafts and file inputs when moving between pages.
export default function OptionPages({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [count, setCount] = useState(1)
  const page = usePage(count, 1)
  useLayoutEffect(() => {
    const el = ref.current!
    const measure = () => {
      if (el.clientWidth) setCount(Math.max(1, Math.round(el.scrollWidth / el.clientWidth)))
    }
    const resize = new ResizeObserver(measure)
    resize.observe(el)
    const contents = new MutationObserver(measure)
    contents.observe(el, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['open', 'hidden', 'class', 'style'] })
    measure()
    return () => { resize.disconnect(); contents.disconnect() }
  }, [])
  useLayoutEffect(() => {
    const el = ref.current!
    const align = () => { el.scrollLeft = page.start * el.clientWidth }
    align()
    const resize = new ResizeObserver(align)
    resize.observe(el)
    return () => resize.disconnect()
  }, [page.start])
  return <div className="option-pages">
    <div className="option-flow" ref={ref} onFocusCapture={event => {
      const el = event.currentTarget
      const x = event.target.getBoundingClientRect().left - el.getBoundingClientRect().left + el.scrollLeft
      if (el.clientWidth) page.go(Math.floor(x / el.clientWidth))
    }}>{children}</div>
    {page.pager}
  </div>
}
