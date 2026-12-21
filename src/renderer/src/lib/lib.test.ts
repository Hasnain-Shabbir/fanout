import { describe, expect, it } from 'vitest'
import type { Project, Worktree } from '@shared/types'
import { fuzzyRank, fuzzyScore } from './fuzzy'
import { keyToAction } from './shortcuts'
import { cycleIndex, groupSections, isProjectVisible, visibleWorktrees } from './tree'

const P = (id: string, group?: string): Project => ({ id, name: id, repoPath: `/r/${id}`, group })
const W = (path: string): Worktree => ({ path, branch: path, head: '', isMain: false, detached: false, locked: false, prunable: false })

describe('fuzzy', () => {
  it('matches subsequences, case-insensitively, and rejects non-matches', () => {
    expect(fuzzyScore('ath', 'saas-backend / auth')).not.toBeNull()
    expect(fuzzyScore('xyz', 'auth')).toBeNull()
    expect(fuzzyScore('', 'anything')).toBe(0)
  })
  it('ranks contiguous / prefix / boundary matches above scattered ones', () => {
    const items = ['user-mgmt', 'auth', 'design-system', 'a-u-t-h-old']
    expect(fuzzyRank(items, 'auth', (s) => s)[0]).toBe('auth')
    expect(fuzzyRank(items, 'ds', (s) => s)[0]).toBe('design-system')
  })
  it('matches across project and branch', () => {
    const items = [{ t: 'saas-frontend / auth' }, { t: 'saas-backend / auth' }, { t: 'saas-backend / users' }]
    expect(fuzzyRank(items, 'back auth', (i) => i.t).map((i) => i.t)).toEqual(['saas-backend / auth'])
  })
  it('keeps order when the query is empty', () => {
    expect(fuzzyRank(['b', 'a'], '  ', (s) => s)).toEqual(['b', 'a'])
  })
})

describe('keyToAction', () => {
  const k = (code: string, extra: object = {}) => ({ metaKey: true, ctrlKey: false, altKey: false, shiftKey: false, code, ...extra })
  it('maps the spec 4.7a shortcuts', () => {
    expect(keyToAction(k('Comma'))).toBe('open-settings')
    expect(keyToAction(k('Comma', { shiftKey: true }))).toBeNull()
    expect(keyToAction(k('Digit1'))).toBe('jump:1')
    expect(keyToAction(k('Digit9'))).toBe('jump:9')
    expect(keyToAction(k('BracketLeft', { shiftKey: true }))).toBe('prev-worktree')
    expect(keyToAction(k('BracketRight', { shiftKey: true }))).toBe('next-worktree')
    expect(keyToAction(k('KeyT'))).toBe('new-shell')
    expect(keyToAction(k('KeyT', { shiftKey: true }))).toBe('new-claude')
    expect(keyToAction(k('KeyG', { shiftKey: true }))).toBe('group-files')
    expect(keyToAction(k('KeyW'))).toBe('close-tab')
    expect(keyToAction(k('KeyN'))).toBe('new-worktree')
    expect(keyToAction(k('KeyO', { shiftKey: true }))).toBe('open-editor')
    expect(keyToAction(k('KeyB'))).toBe('toggle-sidebar')
    expect(keyToAction(k('KeyP'))).toBe('go-to-file')
    expect(keyToAction(k('KeyP', { shiftKey: true }))).toBe('quick-switch')
  })
  it('ignores everything else (copy/paste/clear, plain keys, ctrl/alt combos)', () => {
    expect(keyToAction(k('KeyC'))).toBeNull()
    expect(keyToAction(k('KeyK'))).toBeNull()
    expect(keyToAction(k('KeyO'))).toBeNull() // Cmd+O without shift is not ours
    expect(keyToAction(k('Digit0'))).toBeNull()
    expect(keyToAction({ ...k('KeyT'), metaKey: false })).toBeNull()
    expect(keyToAction(k('KeyT', { ctrlKey: true }))).toBeNull()
    expect(keyToAction(k('KeyT', { altKey: true }))).toBeNull()
  })
})

describe('sidebar tree helpers', () => {
  const projects = [P('a', 'SaaS'), P('solo'), P('b', 'SaaS'), P('c', ' ')]
  it('groups by first appearance, keeping ungrouped projects in place', () => {
    expect(groupSections(projects).map((s) => [s.group, s.projects.map((p) => p.id)])).toEqual([
      ['SaaS', ['a', 'b']],
      [null, ['solo']],
      [null, ['c']]
    ])
  })
  it('lists visible worktrees in sidebar order, skipping collapsed projects and groups', () => {
    const wts = { a: [W('a1'), W('a2')], b: [W('b1')], solo: [W('s1')], c: [] }
    const ids = (c: Record<string, boolean>) => visibleWorktrees(projects, wts, c).map((v) => v.wt.path)
    expect(ids({})).toEqual(['a1', 'a2', 'b1', 's1'])
    expect(ids({ a: true })).toEqual(['b1', 's1'])
    expect(ids({ 'group:SaaS': true })).toEqual(['s1'])
  })
  it('knows which projects are on screen (git polling gate)', () => {
    expect(isProjectVisible(projects[0], {})).toBe(true)
    expect(isProjectVisible(projects[0], { a: true })).toBe(false)
    expect(isProjectVisible(projects[0], { 'group:SaaS': true })).toBe(false)
    expect(isProjectVisible(projects[1], { 'group:SaaS': true })).toBe(true)
  })
  it('cycles with wrap-around', () => {
    expect(cycleIndex(2, 3, 1)).toBe(0)
    expect(cycleIndex(0, 3, -1)).toBe(2)
    expect(cycleIndex(-1, 3, 1)).toBe(0)
    expect(cycleIndex(-1, 3, -1)).toBe(2)
    expect(cycleIndex(0, 0, 1)).toBe(-1)
  })
})

