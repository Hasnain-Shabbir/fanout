import { describe, expect, it } from 'vitest'
import { sanitizeWorkspaces, validateWorkspace } from './workspaces'

const SID = '11111111-1111-4111-8111-111111111111'
const base = () => ({
  id: 'w1',
  name: 'Auth feature',
  savedAt: 1,
  tabs: [
    { kind: 'claude', projectId: 'p', worktreePath: '/r/a', title: 'claude', sessionId: SID },
    { kind: 'shell', projectId: 'p', worktreePath: '/r/a', title: 'shell' },
    { kind: 'diff', projectId: 'p', worktreePath: '/r/b', title: 'changes' }
  ],
  tree: { t: 'split', id: 's2', dir: 'row', ratio: 0.5, a: { t: 'leaf', id: 'p1' }, b: { t: 'leaf', id: 'p2' } },
  panes: { p1: { tabs: [0, 1], active: 1 }, p2: { tabs: [2], active: 2 } },
  focus: 'p2',
  collapsed: { proj: true, other: false },
  sidebarW: 300,
  appTheme: 'monokai'
})
const bad = (patch: (w: ReturnType<typeof base>) => unknown) => {
  const w = base()
  patch(w)
  return validateWorkspace(w)
}

describe('validateWorkspace', () => {
  it('accepts a good workspace and normalises it', () => {
    const r = validateWorkspace(base())
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.value.collapsed).toEqual({ proj: true })
      expect(r.value.tabs[0].sessionId).toBe(SID)
    }
  })
  it('rejects bad names, ids and tab lists', () => {
    expect(bad((w) => (w.name = '  ')).ok).toBe(false)
    expect(bad((w) => (w.name = 'a\nb')).ok).toBe(false)
    expect(bad((w) => (w.id = '../x')).ok).toBe(false)
    expect(bad((w) => (w.tabs = Array(41).fill(w.tabs[0]) as never)).ok).toBe(false)
  })
  it('rejects tabs that could carry more than a pointer', () => {
    expect(bad((w) => ((w.tabs[0] as { kind: string }).kind = 'rm -rf')).ok).toBe(false)
    expect(bad((w) => ((w.tabs[0] as { sessionId?: string }).sessionId = '$(touch x)')).ok).toBe(false)
    expect(bad((w) => ((w.tabs[1] as { sessionId?: string }).sessionId = SID)).ok).toBe(false)
    expect(bad((w) => ((w.tabs[0] as { worktreePath: string }).worktreePath = 'relative')).ok).toBe(false)
    expect(bad((w) => ((w.tabs[0] as { worktreePath: string }).worktreePath = '/a\nb')).ok).toBe(false)
  })
  it('rejects an unknown project when the known set is given', () => {
    expect(validateWorkspace(base(), new Set(['other'])).ok).toBe(false)
    expect(validateWorkspace(base(), new Set(['p'])).ok).toBe(true)
  })
  it('checks that panes, tabs and the layout agree', () => {
    expect(bad((w) => (w.panes.p1.tabs = [0, 9])).ok).toBe(false)
    expect(bad((w) => (w.panes.p2.tabs = [0])).ok).toBe(false) // tab 0 used twice
    expect(bad((w) => (w.panes.p1.active = 2)).ok).toBe(false)
    expect(bad((w) => (w.focus = 'p9')).ok).toBe(false)
    expect(bad((w) => delete (w.panes as Record<string, unknown>).p2).ok).toBe(false)
    expect(bad((w) => ((w.tree as { a: { id: string } }).a.id = 'bad id')).ok).toBe(false)
    expect(bad((w) => ((w.tree as { b: { id: string } }).b.id = 'p1')).ok).toBe(false) // duplicate id
  })
  it('clamps numbers and validates the theme', () => {
    const r = bad((w) => ((w.tree as { ratio: number }).ratio = 7))
    expect(r.ok && (r.value.tree as { ratio: number }).ratio).toBe(0.88)
    const s = bad((w) => (w.sidebarW = 5000))
    expect(s.ok && s.value.sidebarW).toBe(640)
    expect(bad((w) => (w.appTheme = 'neon')).ok).toBe(false)
    expect(bad((w) => (w.appTheme = '__proto__')).ok).toBe(false)
  })
  it('rejects non-objects', () => {
    for (const v of [null, 'x', 4, [], undefined]) expect(validateWorkspace(v).ok).toBe(false)
  })
})

describe('sanitizeWorkspaces', () => {
  it('keeps valid ones, drops junk and duplicates', () => {
    const out = sanitizeWorkspaces([base(), { nope: 1 }, base(), 'x'])
    expect(out).toHaveLength(1)
    expect(sanitizeWorkspaces('junk')).toEqual([])
  })
})
