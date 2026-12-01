import { useEffect, useLayoutEffect, useRef, useState } from 'react'

const DELAY_MS = 120

interface Tip {
  text: string
  x: number
  y: number
  top: number // anchor top, for flipping above
}

/**
 * Fast replacement for the native `title` tooltip (Electron shows those after ~1s). One delegated listener:
 * on hover the element's `title` is moved to `data-tip` (so the slow native tooltip never appears) and shown
 * after DELAY_MS. Nothing per-component; every existing `title` benefits.
 */
export function Tooltip() {
  const [tip, setTip] = useState<Tip | null>(null)
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)

  // Measure after render: keep the tooltip fully on screen (flip above the anchor near the bottom, clamp at the sides).
  useLayoutEffect(() => {
    if (!tip || !ref.current) return setPos(null)
    const w = ref.current.offsetWidth
    const h = ref.current.offsetHeight
    const M = 6
    const left = Math.min(Math.max(tip.x - w / 2, M), window.innerWidth - w - M)
    const top = tip.y + h + M > window.innerHeight ? Math.max(M, tip.top - h - 6) : tip.y
    setPos({ left, top })
  }, [tip])

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    let current: HTMLElement | null = null
    let moved: { el: HTMLElement; title: string } | null = null

    // Give the element its `title` back as soon as the tooltip goes away (keeps a11y + test selectors intact).
    const hide = () => {
      clearTimeout(timer)
      if (moved?.el.isConnected && !moved.el.hasAttribute('title')) moved.el.setAttribute('title', moved.title)
      moved = null
      current = null
      setTip(null)
    }

    const over = (e: MouseEvent) => {
      if (current && current.contains(e.target as Node)) return
      const el = (e.target as Element | null)?.closest?.('[title]') as HTMLElement | null
      if (el === current) return
      hide()
      if (!el) return
      const t = el.getAttribute('title')
      if (t) {
        moved = { el, title: t }
        el.removeAttribute('title')
      }
      const text = t ?? el.getAttribute('data-tip')
      if (!text) return
      current = el
      timer = setTimeout(() => {
        const r = el.getBoundingClientRect()
        if (!el.isConnected) return
        setTip({ text, x: r.left + r.width / 2, y: r.bottom + 6, top: r.top })
      }, DELAY_MS)
    }

    document.addEventListener('mouseover', over, true)
    document.addEventListener('mousedown', hide, true)
    document.addEventListener('keydown', hide, true)
    window.addEventListener('blur', hide)
    return () => {
      document.removeEventListener('mouseover', over, true)
      document.removeEventListener('mousedown', hide, true)
      document.removeEventListener('keydown', hide, true)
      window.removeEventListener('blur', hide)
      clearTimeout(timer)
    }
  }, [])

  if (!tip) return null
  return (
    <div ref={ref} className="tooltip" role="tooltip" style={{ left: pos?.left ?? 0, top: pos?.top ?? tip.y, visibility: pos ? 'visible' : 'hidden' }}>
      {tip.text}
    </div>
  )
}
