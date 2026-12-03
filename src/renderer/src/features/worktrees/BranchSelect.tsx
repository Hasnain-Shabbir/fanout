import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown, GitBranch, Search } from 'lucide-react'
import { Ico } from '../../components/ui/primitives'
import { fuzzyRank } from '../../lib/fuzzy'

interface Props {
  value: string
  onChange: (v: string) => void
  branches: string[]
  current?: string | null
  defaultBranch?: string
  placeholder?: string
  testid?: string
}

const MAX_ROWS = 200

/**
 * Searchable branch picker (replaces the native <select>). Type to filter, ↑/↓ + Enter to pick, Esc to close.
 * The list is portalled to <body> with fixed positioning so the dialog never clips it; it opens upwards near the bottom edge.
 */
export function BranchSelect({ value, onChange, branches, current, defaultBranch, placeholder = 'Choose a branch…', testid }: Props) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [hi, setHi] = useState(0)
  const [pos, setPos] = useState<{ left: number; top: number; width: number; up: boolean } | null>(null)
  const btn = useRef<HTMLButtonElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  const shown = useMemo(() => fuzzyRank(branches, q, (b) => b).slice(0, MAX_ROWS), [branches, q])

  useLayoutEffect(() => {
    if (!open || !btn.current) return
    const r = btn.current.getBoundingClientRect()
    const H = 300
    const up = window.innerHeight - r.bottom < H + 12 && r.top > window.innerHeight - r.bottom
    setPos({ left: r.left, width: r.width, top: up ? r.top - 4 : r.bottom + 4, up })
  }, [open])

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => {
      const t = e.target as Node
      if (btn.current?.contains(t) || (t as Element).closest?.('.bsel-pop')) return
      setOpen(false)
    }
    const blur = () => setOpen(false)
    document.addEventListener('mousedown', close, true)
    window.addEventListener('blur', blur)
    return () => {
      document.removeEventListener('mousedown', close, true)
      window.removeEventListener('blur', blur)
    }
  }, [open])

  useEffect(() => setHi(0), [q, open])
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>('[data-hi="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [hi, open])

  const pick = (b: string) => {
    onChange(b)
    setOpen(false)
    setQ('')
    btn.current?.focus()
  }

  const onKey = (e: React.KeyboardEvent) => {
    e.stopPropagation()
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setHi((h) => Math.min(shown.length - 1, h + 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setHi((h) => Math.max(0, h - 1))
    } else if (e.key === 'Enter') {
      e.preventDefault() // never submits the surrounding form
      if (shown[hi]) pick(shown[hi])
    } else if (e.key === 'Escape') {
      e.preventDefault()
      setOpen(false)
      btn.current?.focus()
    }
  }

  return (
    <>
      <button
        ref={btn}
        type="button"
        className={`bsel ${open ? 'open' : ''}`}
        data-testid={testid}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            setOpen(true)
          }
        }}
      >
        <Ico as={GitBranch} size={14} />
        <span className={`bsel-val ${value ? '' : 'ph'}`}>{value || placeholder}</span>
        {value && value === defaultBranch && <span className="bsel-tag">default</span>}
        <Ico as={ChevronDown} size={14} className="bsel-chev" />
      </button>
      {open &&
        pos &&
        createPortal(
          <div className="bsel-pop" role="listbox" style={{ left: pos.left, width: pos.width, top: pos.up ? undefined : pos.top, bottom: pos.up ? window.innerHeight - pos.top : undefined }} onKeyDown={onKey}>
            <div className="bsel-search">
              <Ico as={Search} size={13} />
              <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search branches…" data-testid="bsel-search" />
            </div>
            <div className="bsel-list" ref={listRef}>
              {shown.length === 0 && <div className="bsel-none">No branch matches “{q}”.</div>}
              {shown.map((b, i) => (
                <div key={b} role="option" aria-selected={b === value} data-hi={i === hi} className={`bsel-item ${i === hi ? 'hi' : ''} ${b === value ? 'sel' : ''}`} data-testid="bsel-item" onMouseEnter={() => setHi(i)} onClick={() => pick(b)}>
                  <Ico as={GitBranch} size={13} />
                  <span className="bsel-name">{b}</span>
                  {b === defaultBranch && <span className="bsel-tag">default</span>}
                  {b === current && <span className="bsel-tag cur">current</span>}
                  {b === value && <Ico as={Check} size={14} className="bsel-check" />}
                </div>
              ))}
              {branches.length > MAX_ROWS && !q && <div className="bsel-none">Showing {MAX_ROWS} of {branches.length}. Type to search.</div>}
            </div>
          </div>,
          document.body
        )}
    </>
  )
}
