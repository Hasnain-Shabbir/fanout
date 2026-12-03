import { describe, expect, it } from 'vitest'
import { addTab, focusedTerm, initialLayout, leaves, paneOfTerm, splitPane } from './panes'
import { restoreLayout, snapshotWorkspace, type SnapshotTerm } from './workspaces'
import { validateWorkspace } from '../../../shared/workspaces'

const SID = '11111111-1111-4111-8111-111111111111'
const t = (id: string, kind: SnapshotTerm['kind'], extra: Partial<SnapshotTerm> = {}): SnapshotTerm => ({ id, kind, projectId: 'p', worktreePath: '/r/a', title: id, ...extra })

describe('snapshot and restore', () => {
  const terms = [t('a', 'claude', { sessionId: SID }), t('b', 'shell'), t('c', 'diff'), t('x', 'files')]
  let l = addTab(addTab(initialLayout(), 'a'), 'b')
  l = splitPane(l, 'p1', 'row')!.layout
  l = addTab(l, 'c') // lands in the new focused pane
  const ui = { collapsed: { proj: true }, sidebarW: 320, appTheme: 'monokai' as const }

  it('captures tabs in pane order with indexes, the active tab and the focus', () => {
    const s = snapshotWorkspace(l, terms, ui)
    expect(s.tabs.map((x) => x.kind)).toEqual(['claude', 'shell', 'diff'])
    expect(s.tabs[0].sessionId).toBe(SID)
    expect(s.panes.p1).toEqual({ tabs: [0, 1], active: 1 })
    expect(s.panes.p2).toEqual({ tabs: [2], active: 2 })
    expect(s.focus).toBe('p2')
    expect(s.appTheme).toBe('monokai')
  })
  it('does not save terminals that are in no pane, and only Claude tabs carry session or group ids', () => {
    const s = snapshotWorkspace(l, [...terms, t('b', 'shell', { sessionId: SID, groupId: 'g' })].slice(0, 4), ui)
    expect(s.tabs.some((x) => x.title === 'x')).toBe(false)
    expect(s.tabs[1].sessionId).toBeUndefined()
  })
  it('a group files tab keeps its group id', () => {
    const g = snapshotWorkspace(addTab(initialLayout(), 'g'), [t('g', 'gfiles', { groupId: 'grp1' })], ui)
    expect(g.tabs).toEqual([{ kind: 'gfiles', projectId: 'p', worktreePath: '/r/a', title: 'g', groupId: 'grp1' }])
  })
  it('the snapshot passes the strict validator once it has a name, id and time', () => {
    const s = snapshotWorkspace(l, terms, ui)
    expect(validateWorkspace({ ...s, id: 'w', name: 'n', savedAt: 1 }).ok).toBe(true)
  })
  it('restores the same arrangement with new terminal ids', () => {
    const s = snapshotWorkspace(l, terms, ui)
    const r = restoreLayout(s, ['n0', 'n1', 'n2'])
    expect(leaves(r.tree)).toEqual(['p1', 'p2'])
    expect(r.panes.p1).toEqual({ tabs: ['n0', 'n1'], active: 'n1' })
    expect(focusedTerm(r)).toBe('n2')
    expect(paneOfTerm(r, 'n2')).toBe('p2')
    expect(r.seq).toBe(2)
  })
  it('drops tabs that could not be opened and collapses a pane left empty', () => {
    const s = snapshotWorkspace(l, terms, ui)
    const r = restoreLayout(s, ['n0', 'n1', undefined])
    expect(leaves(r.tree)).toEqual(['p1'])
    expect(r.panes.p1.tabs).toEqual(['n0', 'n1'])
    expect(r.focus).toBe('p1')
  })
  it('falls back to the first tab when the active one is gone, and to an empty layout when nothing opened', () => {
    const s = snapshotWorkspace(l, terms, ui)
    expect(restoreLayout(s, ['n0', undefined, 'n2']).panes.p1).toEqual({ tabs: ['n0'], active: 'n0' })
    const none = restoreLayout(s, [undefined, undefined, undefined])
    expect(leaves(none.tree)).toHaveLength(1)
    expect(none.panes[leaves(none.tree)[0]].tabs).toEqual([])
  })
})
