/**
 * Tiled pane layout (renderer state only, never persisted). Pure: no React, no DOM.
 *
 * The work area is a binary tree of splits (like tmux / VS Code editor groups). Every leaf is a pane; every pane
 * owns an ordered list of terminal ids ("tabs") and shows one of them. Terminals themselves stay mounted in React
 * for their whole life, the layout only decides where (and whether) each one is shown, so no pty ever restarts
 * because of a layout change.
 */
export type Dir = 'row' | 'col' // row = panes side by side, col = stacked

export type Node = { t: 'leaf'; id: string } | { t: 'split'; id: string; dir: Dir; ratio: number; a: Node; b: Node }

export interface PaneState {
  tabs: string[]
  active?: string
}

export interface Layout {
  tree: Node
  panes: Record<string, PaneState>
  focus: string
  seq: number
}

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export interface Divider {
  id: string
  dir: Dir
  /** Rect of the whole split this divider belongs to (fractions of the work area). */
  box: Rect
  ratio: number
}

export const MIN_RATIO = 0.12
export const MAX_PANES = 9

export function initialLayout(): Layout {
  return { tree: { t: 'leaf', id: 'p1' }, panes: { p1: { tabs: [] } }, focus: 'p1', seq: 1 }
}

export const leaves = (n: Node): string[] => (n.t === 'leaf' ? [n.id] : [...leaves(n.a), ...leaves(n.b)])
export const paneCount = (l: Layout) => leaves(l.tree).length

export const paneOfTerm = (l: Layout, termId: string): string | undefined => Object.keys(l.panes).find((p) => l.panes[p].tabs.includes(termId))

/** The terminal shown in the focused pane. */
export const focusedTerm = (l: Layout): string | undefined => l.panes[l.focus]?.active

const clampRatio = (r: number) => Math.min(1 - MIN_RATIO, Math.max(MIN_RATIO, r))

function withPane(l: Layout, id: string, f: (p: PaneState) => PaneState): Layout {
  return { ...l, panes: { ...l.panes, [id]: f(l.panes[id] ?? { tabs: [] }) } }
}

/** Put a terminal into a pane (default: the focused one), show it and focus that pane. Moves it if it lives elsewhere. */
export function addTab(l: Layout, termId: string, paneId: string = l.focus): Layout {
  const to = l.panes[paneId] ? paneId : l.focus
  const from = paneOfTerm(l, termId)
  let next = l
  if (from) next = dropTab(next, from, termId)
  next = withPane(next, to, (p) => ({ tabs: p.tabs.includes(termId) ? p.tabs : [...p.tabs, termId], active: termId }))
  return { ...next, focus: to }
}

function dropTab(l: Layout, paneId: string, termId: string): Layout {
  return withPane(l, paneId, (p) => {
    const i = p.tabs.indexOf(termId)
    if (i < 0) return p
    const tabs = p.tabs.filter((t) => t !== termId)
    const active = p.active === termId ? (tabs[i] ?? tabs[i - 1]) : p.active
    return { tabs, active }
  })
}

/** A terminal was closed. */
export function removeTerm(l: Layout, termId: string): Layout {
  const from = paneOfTerm(l, termId)
  return from ? dropTab(l, from, termId) : l
}

/** Drop panes that have no tabs (after a close or a drag-out), always keeping at least one. */
export function collapseEmpty(l: Layout): Layout {
  let next = l
  for (const id of leaves(l.tree)) {
    if (paneCount(next) > 1 && next.panes[id]?.tabs.length === 0) next = closePane(next, id)
  }
  return next
}

/** Show a terminal that already lives in some pane and focus that pane. */
export function activateTerm(l: Layout, termId: string): Layout {
  const from = paneOfTerm(l, termId)
  if (!from) return l
  return { ...withPane(l, from, (p) => ({ ...p, active: termId })), focus: from }
}

/** Move the focused pane's active tab one step (no wrap). Null when there is no tab on that side. */
export function stepTab(l: Layout, dir: 'left' | 'right'): Layout | null {
  const p = l.panes[l.focus]
  if (!p) return null
  const i = p.tabs.indexOf(p.active ?? '')
  const j = i + (dir === 'right' ? 1 : -1)
  if (i < 0 || j < 0 || j >= p.tabs.length) return null
  return activateTerm(l, p.tabs[j])
}

export const focusPane = (l: Layout, paneId: string): Layout => (l.panes[paneId] && l.focus !== paneId ? { ...l, focus: paneId } : l)

/** A terminal was restarted in place (new pty id, same tab slot). */
export function replaceTerm(l: Layout, oldId: string, newId: string): Layout {
  const from = paneOfTerm(l, oldId)
  if (!from) return l
  return withPane(l, from, (p) => ({ tabs: p.tabs.map((t) => (t === oldId ? newId : t)), active: p.active === oldId ? newId : p.active }))
}

/** Move a tab to slot `index` of a pane (within its own pane or into another), show it and focus that pane. `index` counts the
 * tabs as currently displayed, so dropping before tab i is `i` and after the last tab is `tabs.length`. */
export function moveTab(l: Layout, termId: string, paneId: string, index: number): Layout {
  const from = paneOfTerm(l, termId)
  if (!from || !l.panes[paneId]) return l
  const shown = l.panes[paneId].tabs
  let at = Math.max(0, Math.min(index, shown.length))
  if (from === paneId && shown.indexOf(termId) < at) at--
  const base = from === paneId ? l : dropTab(l, from, termId)
  const next = withPane(base, paneId, (p) => {
    const rest = p.tabs.filter((t) => t !== termId)
    rest.splice(at, 0, termId)
    return { tabs: rest, active: termId }
  })
  return { ...next, focus: paneId }
}

function replaceLeaf(n: Node, id: string, f: (leaf: Node) => Node): Node {
  if (n.t === 'leaf') return n.id === id ? f(n) : n
  return { ...n, a: replaceLeaf(n.a, id, f), b: replaceLeaf(n.b, id, f) }
}

/** Split a pane in two. The new (empty) pane is placed after the old one, or before it with `before`. Returns null at the pane limit. */
export function splitPane(l: Layout, paneId: string, dir: Dir, before = false): { layout: Layout; paneId: string } | null {
  if (!l.panes[paneId] || paneCount(l) >= MAX_PANES) return null
  const seq = l.seq + 1
  const newId = `p${seq}`
  const splitId = `s${seq}`
  const tree = replaceLeaf(l.tree, paneId, (leaf) => {
    const fresh: Node = { t: 'leaf', id: newId }
    return { t: 'split', id: splitId, dir, ratio: 0.5, a: before ? fresh : leaf, b: before ? leaf : fresh }
  })
  return { layout: { tree, panes: { ...l.panes, [newId]: { tabs: [] } }, focus: newId, seq }, paneId: newId }
}

function removeLeaf(n: Node, id: string): Node | null {
  if (n.t === 'leaf') return n.id === id ? null : n
  const a = removeLeaf(n.a, id)
  const b = removeLeaf(n.b, id)
  if (!a) return b
  if (!b) return a
  return { ...n, a, b }
}

/** Close a pane. Its tabs are kept: they move into the neighbouring pane (nothing is killed). */
export function closePane(l: Layout, paneId: string): Layout {
  const ids = leaves(l.tree)
  if (ids.length <= 1 || !ids.includes(paneId)) return l
  const tree = removeLeaf(l.tree, paneId)!
  const i = ids.indexOf(paneId)
  const target = ids[i + 1] ?? ids[i - 1]
  const old = l.panes[paneId]
  const { [paneId]: _gone, ...panes } = l.panes
  let next: Layout = { ...l, tree, panes }
  for (const t of old.tabs) next = withPane(next, target, (p) => ({ tabs: [...p.tabs, t], active: p.active ?? t }))
  if (old.active) next = withPane(next, target, (p) => ({ ...p, active: old.active }))
  return { ...next, focus: l.focus === paneId ? target : l.focus }
}

export function setRatio(l: Layout, splitId: string, ratio: number): Layout {
  const f = (n: Node): Node => (n.t === 'leaf' ? n : n.id === splitId ? { ...n, ratio: clampRatio(ratio) } : { ...n, a: f(n.a), b: f(n.b) })
  return { ...l, tree: f(l.tree) }
}

/** Give every pane the same share of the space (ratios follow the number of panes on each side). */
export function equalize(l: Layout): Layout {
  const f = (n: Node): Node => {
    if (n.t === 'leaf') return n
    const la = leaves(n.a).length
    const lb = leaves(n.b).length
    return { ...n, ratio: la / (la + lb), a: f(n.a), b: f(n.b) }
  }
  return { ...l, tree: f(l.tree) }
}

/** Rebuild the tree as an even grid (2 -> 2 columns, 3/4 -> 2x2, 5/6 -> 3x2, ...). Panes and their tabs are untouched. */
export function tileGrid(l: Layout): Layout {
  const ids = leaves(l.tree)
  const n = ids.length
  if (n < 2) return l
  const cols = Math.ceil(Math.sqrt(n))
  let seq = l.seq
  const rows: string[][] = []
  for (let i = 0; i < n; i += cols) rows.push(ids.slice(i, i + cols))
  const chain = (items: Node[], dir: Dir): Node => {
    if (items.length === 1) return items[0]
    const [first, ...rest] = items
    seq += 1
    return { t: 'split', id: `s${seq}`, dir, ratio: 1 / items.length, a: first, b: chain(rest, dir) }
  }
  const rowNodes = rows.map((r) => chain(r.map((id): Node => ({ t: 'leaf', id })), 'row'))
  return { ...l, tree: chain(rowNodes, 'col'), seq }
}

/** Where every pane and divider sits, as fractions (0..1) of the work area. */
export function computeLayout(tree: Node): { rects: Record<string, Rect>; dividers: Divider[] } {
  const rects: Record<string, Rect> = {}
  const dividers: Divider[] = []
  const walk = (n: Node, r: Rect) => {
    if (n.t === 'leaf') {
      rects[n.id] = r
      return
    }
    dividers.push({ id: n.id, dir: n.dir, box: r, ratio: n.ratio })
    if (n.dir === 'row') {
      const wa = r.w * n.ratio
      walk(n.a, { x: r.x, y: r.y, w: wa, h: r.h })
      walk(n.b, { x: r.x + wa, y: r.y, w: r.w - wa, h: r.h })
    } else {
      const ha = r.h * n.ratio
      walk(n.a, { x: r.x, y: r.y, w: r.w, h: ha })
      walk(n.b, { x: r.x, y: r.y + ha, w: r.w, h: r.h - ha })
    }
  }
  walk(tree, { x: 0, y: 0, w: 1, h: 1 })
  return { rects, dividers }
}

/** Ratio for a divider dragged to pointer position (fractions of the work area) inside its split box. */
export function ratioFromPointer(d: Pick<Divider, 'dir' | 'box'>, px: number, py: number): number {
  return d.dir === 'row' ? (px - d.box.x) / d.box.w : (py - d.box.y) / d.box.h
}

export type Side = 'left' | 'right' | 'up' | 'down'

/**
 * The pane next to `from` in a direction (no wrap-around), judged on the laid-out rectangles: it must touch that edge
 * and overlap `from` along the other axis; the closest wins, then the one overlapping most. Null at the edge.
 */
export function neighborPane(rects: Record<string, Rect>, from: string, side: Side): string | null {
  const a = rects[from]
  if (!a) return null
  const EPS = 1e-6
  const horiz = side === 'left' || side === 'right'
  let best: { id: string; gap: number; overlap: number } | null = null
  for (const [id, r] of Object.entries(rects)) {
    if (id === from) continue
    const gap = side === 'right' ? r.x - (a.x + a.w) : side === 'left' ? a.x - (r.x + r.w) : side === 'down' ? r.y - (a.y + a.h) : a.y - (r.y + r.h)
    if (gap < -EPS) continue
    const overlap = horiz ? Math.min(a.y + a.h, r.y + r.h) - Math.max(a.y, r.y) : Math.min(a.x + a.w, r.x + r.w) - Math.max(a.x, r.x)
    if (overlap <= EPS) continue
    if (!best || gap < best.gap - EPS || (Math.abs(gap - best.gap) <= EPS && overlap > best.overlap + EPS)) best = { id, gap, overlap }
  }
  return best?.id ?? null
}

/** Accumulates trackpad horizontal scroll into at most one pane switch per gesture (inertia events are ignored until the gesture goes quiet). */
export interface SwipeState {
  acc: number
  last: number
  locked: boolean
}
export const newSwipe = (): SwipeState => ({ acc: 0, last: 0, locked: false })
export const SWIPE_THRESHOLD = 60
export const SWIPE_QUIET_MS = 160

/**
 * Feed one wheel event. Returns 'right' / 'left' when the gesture crossed the threshold, else null. Only a clearly
 * horizontal gesture counts (vertical scrolling inside the terminal is never touched).
 */
export function swipeStep(s: SwipeState, e: { deltaX: number; deltaY: number }, now: number): 'left' | 'right' | null {
  if (now - s.last > SWIPE_QUIET_MS) {
    s.acc = 0
    s.locked = false
  }
  s.last = now
  if (s.locked) return null
  if (Math.abs(e.deltaX) < Math.abs(e.deltaY) * 1.5) {
    s.acc = 0
    return null
  }
  s.acc += e.deltaX
  if (Math.abs(s.acc) < SWIPE_THRESHOLD) return null
  const dir = s.acc > 0 ? 'right' : 'left'
  s.locked = true
  s.acc = 0
  return dir
}
