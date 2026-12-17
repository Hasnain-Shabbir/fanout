import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Worktree } from '../../shared/types'
import { checkWorktreeName } from './nameCheck'

const W = (path: string, extra: Partial<Worktree> = {}): Worktree => ({ path, branch: 'b', head: '', isMain: false, detached: false, locked: false, prunable: false, ...extra })

describe('checkWorktreeName', () => {
  let root: string
  let repo: string
  let base: string
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'fanout-namecheck-'))
    repo = join(root, 'repo')
    base = join(root, 'repo-worktrees')
    mkdirSync(repo)
    mkdirSync(base)
  })
  afterEach(() => rmSync(root, { recursive: true, force: true }))

  it('is null for a free name', () => {
    expect(checkWorktreeName(repo, 'dev', [W(repo, { isMain: true })])).toBeNull()
  })
  it('a live worktree on another branch: says which branch and suggests a free name', () => {
    mkdirSync(join(base, 'dev'))
    const r = checkWorktreeName(repo, 'dev', [W(join(base, 'dev'), { branch: 'other' })])
    expect(r).toEqual({ kind: 'worktree', path: join(base, 'dev'), branch: 'other', suggestion: 'dev-2' })
  })
  it('a deleted folder git still lists: missing', () => {
    const r = checkWorktreeName(repo, 'dev', [W(join(base, 'dev'), { prunable: true })])
    expect(r).toMatchObject({ kind: 'missing', suggestion: 'dev-2' })
  })
  it('a plain folder in the way: folder, and the suggestion skips taken names', () => {
    mkdirSync(join(base, 'dev'))
    mkdirSync(join(base, 'dev-2'))
    expect(checkWorktreeName(repo, 'dev', [])).toMatchObject({ kind: 'folder', suggestion: 'dev-3' })
  })
  it('respects a custom base folder', () => {
    const custom = join(root, 'elsewhere')
    mkdirSync(join(custom, 'dev'), { recursive: true })
    expect(checkWorktreeName(repo, 'dev', [], custom)).toMatchObject({ kind: 'folder', path: join(custom, 'dev') })
    expect(checkWorktreeName(repo, 'dev', [])).toBeNull()
  })
  it('rejects an invalid name', () => {
    expect(() => checkWorktreeName(repo, '../evil', [])).toThrow()
  })
})
