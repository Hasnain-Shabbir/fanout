import { useEffect, useRef, type CSSProperties, type MouseEvent as RMouseEvent, type ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { STATUS_LABEL } from '@shared/statusRank'
import type { DiffStatus, PtyStatus } from '@shared/types'

/**
 * One icon family for the whole UI (lucide: 24px grid, rounded strokes). Icons come in two states:
 * outline (default) and "filled" (tinted fill under the stroke) for active / on states.
 */
export function Ico({ as: Icon, size = 15, filled = false, strokeWidth = 1.8, className, style }: { as: LucideIcon; size?: number; filled?: boolean; strokeWidth?: number; className?: string; style?: CSSProperties }) {
  return <Icon size={size} strokeWidth={strokeWidth} fill={filled ? 'currentColor' : 'none'} fillOpacity={filled ? 0.28 : 0} className={className} style={style} aria-hidden="true" />
}

/** Square icon button with a rounded container: hover tint, pressed state, and an "on" state (filled icon + accent container). */
export function IconButton({ icon, title, on = false, size = 15, danger = false, className = '', onClick, disabled, testid, label }: {
  icon: LucideIcon
  title: string
  on?: boolean
  size?: number
  danger?: boolean
  className?: string
  onClick?: (e: RMouseEvent<HTMLButtonElement>) => void
  disabled?: boolean
  testid?: string
  label?: string
}) {
  return (
    <button type="button" className={`ibtn ${on ? 'on' : ''} ${danger ? 'danger' : ''} ${className}`} title={title} aria-label={label ?? title} aria-pressed={on || undefined} disabled={disabled} data-testid={testid} onClick={onClick}>
      <Ico as={icon} size={size} filled={on} />
    </button>
  )
}


/** Status language: spinner = working, amber diamond = needs you, quiet green dot = idle, hollow = ended, nothing = no terminal. */
/** `shell`: the spinner means Claude is working, so a busy shell (dev server, watcher) gets a steady mark instead. */
export function StatusMark({ status, live, shell }: { status?: PtyStatus; live?: boolean; shell?: boolean }) {
  const busyShell = shell && status === 'working'
  const cls = busyShell ? 'shell-running' : status ?? (live ? 'idle' : 'none')
  const title = busyShell ? 'Command running' : status ? STATUS_LABEL[status] : live ? 'terminal open' : 'no terminal'
  return <span className={`dot ${cls}`} title={title} data-status={status ?? ''} />
}

export interface MenuItem {
  label?: string
  icon?: LucideIcon
  onClick?: () => void
  danger?: boolean
  hint?: string
  sep?: boolean
  on?: boolean
  testid?: string
}
export interface MenuState {
  x: number
  y: number
  items: MenuItem[]
}

/** Anchors a popover menu under a button (right-aligned to it). */
export function menuAt(e: RMouseEvent<HTMLElement>, items: MenuItem[]): MenuState {
  const r = e.currentTarget.getBoundingClientRect()
  return { x: r.right, y: r.bottom + 4, items }
}

export function PopMenu({ menu, onClose }: { menu: MenuState; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const down = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose()
    }
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('mousedown', down, true)
    window.addEventListener('keydown', key, true)
    window.addEventListener('blur', onClose)
    return () => {
      window.removeEventListener('mousedown', down, true)
      window.removeEventListener('keydown', key, true)
      window.removeEventListener('blur', onClose)
    }
  }, [onClose])
  // Keep inside the window: right edge at x, flip above when there is no room below.
  const style: CSSProperties = { top: Math.min(menu.y, window.innerHeight - 24 - menu.items.length * 30), left: Math.max(8, Math.min(menu.x - 248, window.innerWidth - 256)) }
  return (
    <div ref={ref} className="popmenu" style={style} role="menu" data-testid="popmenu">
      {menu.items.map((it, i) =>
        it.sep ? (
          <div key={i} className="pm-sep" />
        ) : (
          <button
            key={i}
            type="button"
            role="menuitem"
            data-testid={it.testid}
            className={`pm-item ${it.danger ? 'danger' : ''}`}
            onClick={() => {
              onClose()
              it.onClick?.()
            }}
          >
            {it.icon && <Ico as={it.icon} size={14} filled={it.on} />}
            <span className="pm-label">{it.label}</span>
            {it.hint && <span className="pm-hint">{it.hint}</span>}
          </button>
        )
      )}
    </div>
  )
}

export function Kbd({ children }: { children: ReactNode }) {
  return <span className="kbd">{children}</span>
}

/** Stable accent tint per project (mockup: each project gets its own folder chip colour). */
const TINTS: [string, string][] = [
  ['#A9B0FF', 'rgba(139,147,255,.18)'],
  ['#6FD6BF', 'rgba(79,195,170,.16)'],
  ['#F5B544', 'rgba(245,181,68,.15)'],
  ['#FF8FB1', 'rgba(255,143,177,.15)'],
  ['#7CC4FF', 'rgba(79,179,255,.16)'],
  ['#C6A0FF', 'rgba(176,130,255,.16)']
]
export function tintAt(i: number): { fg: string; bg: string } {
  const [fg, bg] = TINTS[i % TINTS.length]
  return { fg, bg }
}
export function tintFor(id: string): { fg: string; bg: string } {
  let h = 0
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0
  const [fg, bg] = TINTS[h % TINTS.length]
  return { fg, bg }
}

const GIT_STATUS_TITLE: Record<DiffStatus, string> = { A: 'Added', M: 'Modified', D: 'Deleted', R: 'Renamed', T: 'Type changed', U: 'Untracked (new)' }

/** The one git-status letter badge (M, A, D, R, T, U) used by the diff list and the file tree; colours come from the theme. */
export function StatusBadge({ status, className = '' }: { status: DiffStatus; className?: string }) {
  return (
    <span className={`stb stb-${status} ${className}`} title={GIT_STATUS_TITLE[status]} aria-label={GIT_STATUS_TITLE[status]}>
      {status}
    </span>
  )
}
