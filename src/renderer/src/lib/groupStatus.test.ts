import { describe, expect, it } from 'vitest'
import { summarizeGroup, type GroupTerm } from './groupStatus'

const g = { id: 'g1', name: 'F01 Auth', slug: 'f01-auth', createdAt: 0, members: [{ projectId: 'p', worktreePath: '/fe', role: 'Frontend' }, { projectId: 'p', worktreePath: '/be', role: 'Backend' }] }
const t = (id: string, path: string, over: Partial<GroupTerm> = {}): GroupTerm => ({ id, projectId: 'p', worktreePath: path, kind: 'claude', groupId: 'g1', ...over })
const known = () => true

describe('summarizeGroup', () => {
  it('no sessions: nothing running, no overall status', () => {
    const s = summarizeGroup(g, [], {}, {}, known)
    expect(s.overall).toBeNull()
    expect(s.line).toBe('Frontend not running · Backend not running')
  })
  it('the overall status is the most urgent member, and the line names each role', () => {
    const s = summarizeGroup(g, [t('a', '/fe'), t('b', '/be')], { a: 'working', b: 'needs-input' }, {}, known)
    expect(s.overall).toBe('needs-input')
    expect(s.line).toBe('Frontend working · Backend needs input')
    expect(s.members.map((m) => m.running)).toEqual([true, true])
  })
  it('a session with no status yet counts as idle, not as not running', () => {
    expect(summarizeGroup(g, [t('a', '/fe')], {}, {}, known).members[0].status).toBe('idle')
  })
  it('only the group\'s own Claude sessions count: other sessions of the same worktree are ignored', () => {
    const terms = [t('plain', '/fe', { groupId: undefined }), t('shell', '/fe', { kind: 'shell' }), t('other', '/fe', { groupId: 'g2' }), t('diff', '/fe', { kind: 'diff' })]
    const s = summarizeGroup(g, terms, { plain: 'needs-input', shell: 'working', other: 'working', diff: 'working' }, {}, known)
    expect(s.members[0].running).toBe(false)
    expect(s.overall).toBeNull()
  })
  it('several group sessions in one worktree: the most urgent wins', () => {
    const s = summarizeGroup(g, [t('a', '/fe'), t('a2', '/fe')], { a: 'idle', a2: 'working' }, {}, known)
    expect(s.members[0].status).toBe('working')
  })
  it('an ended session is shown as ended and ranks below everything else', () => {
    const s = summarizeGroup(g, [t('a', '/fe'), t('b', '/be')], { a: 'exited', b: 'idle' }, {}, known)
    expect(s.line).toBe('Frontend ended · Backend idle')
    expect(s.overall).toBe('idle')
  })
  it('sums uncommitted changes over the members and flags a worktree that is gone', () => {
    const git = { p: { '/fe': { dirty: 3, ahead: 0, behind: 0, upstream: null }, '/be': { dirty: 2, ahead: 0, behind: 0, upstream: null } } }
    const s = summarizeGroup(g, [], {}, git, (_p, path) => path !== '/be')
    expect(s.dirty).toBe(5)
    expect(s.line).toBe('Frontend not running · Backend missing')
  })
})
