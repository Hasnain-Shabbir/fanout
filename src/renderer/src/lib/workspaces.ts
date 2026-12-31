import type { AppThemeId } from '@shared/appThemes'
import type { SavedNode, SavedTab, SavedWorkspace } from '@shared/types'
import { collapseEmpty, initialLayout, leaves, type Layout, type Node } from './panes'

/** Pure: turn the live layout into a saveable workspace, and a saved one back into a layout. No React, no IPC. */
export interface SnapshotTerm {
  id: string
  /** Chat tabs go into the last session only, not into named workspaces. */
  kind: SavedTab['kind']
  projectId: string
  worktreePath: string
  title: string
  groupId?: string
  /** Claude tabs: the conversation this tab holds, when known and verified to exist. */
  sessionId?: string
}

const toSaved = (n: Node): SavedNode => (n.t === 'leaf' ? { t: 'leaf', id: n.id } : { t: 'split', id: n.id, dir: n.dir, ratio: n.ratio, a: toSaved(n.a), b: toSaved(n.b) })

export function snapshotWorkspace(
  layout: Layout,
  terms: readonly SnapshotTerm[],
  ui: { collapsed: Record<string, boolean>; sidebarW: number; appTheme: AppThemeId },
  opts: { chats?: boolean } = {}
): Omit<SavedWorkspace, 'id' | 'savedAt' | 'name'> {
  const byId = new Map(terms.map((t) => [t.id, t]))
  const tabs: SavedTab[] = []
  const indexOf = new Map<string, number>()
  const panes: SavedWorkspace['panes'] = {}
  for (const pane of leaves(layout.tree)) {
    const idx: number[] = []
    for (const id of layout.panes[pane]?.tabs ?? []) {
      const t = byId.get(id)
      if (!t || (t.kind === 'chat' && !opts.chats)) continue
      indexOf.set(id, tabs.length)
      idx.push(tabs.length)
      const tab: SavedTab = { kind: t.kind, projectId: t.projectId, worktreePath: t.worktreePath, title: t.title }
      if ((t.kind === 'claude' || t.kind === 'chat') && t.sessionId) tab.sessionId = t.sessionId
      if ((t.kind === 'claude' || t.kind === 'gfiles') && t.groupId) tab.groupId = t.groupId
      tabs.push(tab)
    }
    const active = layout.panes[pane]?.active
    const a = active === undefined ? undefined : indexOf.get(active)
    panes[pane] = a === undefined ? { tabs: idx } : { tabs: idx, active: a }
  }
  return { tabs, tree: toSaved(layout.tree), panes, focus: layout.focus, collapsed: ui.collapsed, sidebarW: ui.sidebarW, appTheme: ui.appTheme }
}

const numOf = (id: string) => Number(id.slice(1))
const maxSeq = (n: SavedNode): number => (n.t === 'leaf' ? numOf(n.id) : Math.max(numOf(n.id), maxSeq(n.a), maxSeq(n.b)))
const toNode = (n: SavedNode): Node => (n.t === 'leaf' ? { t: 'leaf', id: n.id } : { t: 'split', id: n.id, dir: n.dir, ratio: n.ratio, a: toNode(n.a), b: toNode(n.b) })

/**
 * Rebuild the layout. `termIdAt[i]` is the new terminal id of saved tab i, or undefined when that tab could not be opened
 * (its worktree is gone, the group is gone…): such tabs are dropped and panes left empty collapse away.
 */
export function restoreLayout(ws: Pick<SavedWorkspace, 'tree' | 'panes' | 'focus'>, termIdAt: ReadonlyArray<string | undefined>): Layout {
  const panes: Layout['panes'] = {}
  for (const [pane, p] of Object.entries(ws.panes)) {
    const tabs = p.tabs.map((i) => termIdAt[i]).filter((x): x is string => !!x)
    const active = p.active === undefined ? undefined : termIdAt[p.active]
    panes[pane] = { tabs, active: active && tabs.includes(active) ? active : tabs[0] }
  }
  const ids = Object.keys(panes)
  if (ids.length === 0) return initialLayout()
  const focus = panes[ws.focus] && panes[ws.focus].tabs.length > 0 ? ws.focus : (ids.find((id) => panes[id].tabs.length > 0) ?? ids[0])
  const layout: Layout = { tree: toNode(ws.tree), panes, focus, seq: maxSeq(ws.tree) }
  return collapseEmpty(layout)
}
