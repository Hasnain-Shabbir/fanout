import type { PtyStatus, StatusSnapshot } from '@shared/types'
import { BookOpenText, FileText, FolderTree, GitCompare, Sparkles, SquareTerminal } from 'lucide-react'
import type { CSSProperties } from 'react'
import { StatusMark } from '../components/ui/primitives'
import type { Rect } from '../lib/panes'
import type { Sel, Term } from './types'

export const DRAG_MIME = 'application/x-fanout'

export const keyOf = (s: Sel) => `${s.projectId}::${s.path}`

export const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e))

export const STATUS_LABEL: Record<PtyStatus, string> = { working: 'working', 'needs-input': 'needs input', idle: 'idle', exited: 'exited' }

export const shortTitle = (t: string, n = 22) => (t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t)

export const EMPTY_SNAP: StatusSnapshot = { pty: {}, worktree: {} }

export const Dot = StatusMark

/** Pane header width below which the secondary actions move into a ⋯ menu. */
export const COMPACT_PANE_PX = 480

export const kindIcon = (k: Term['kind']) => (k === 'shell' ? SquareTerminal : k === 'diff' ? GitCompare : k === 'reply' ? BookOpenText : k === 'files' ? FolderTree : k === 'gfiles' ? FileText : Sparkles)

export const KIND_LABEL = { claude: 'Claude session', shell: 'Shell', diff: 'Changes (diff)', reply: 'Latest reply (markdown)', files: 'Files', gfiles: 'Group files' } as const

/** Height of a pane's tab strip. Terminals sit below it (CSS calc), so panes can be any size. */
export const HEAD = 36

export const pct = (v: number) => `${+(v * 100).toFixed(3)}%`

export const frame = (r: Rect): CSSProperties => ({ left: pct(r.x), top: pct(r.y), width: pct(r.w), height: pct(r.h) })

export const body = (r: Rect): CSSProperties => ({ left: pct(r.x), top: `calc(${pct(r.y)} + ${HEAD}px)`, width: pct(r.w), height: `calc(${pct(r.h)} - ${HEAD}px)` })
