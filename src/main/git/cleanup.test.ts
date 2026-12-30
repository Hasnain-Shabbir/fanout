import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { holdsAnother, inspectWorktree, parsePorcelain } from './cleanup'
import { listWorktrees } from './git'

it('parsePorcelain splits changed from untracked and skips the old name of a rename', () => {
  expect(parsePorcelain(' M a.ts\0R  new.ts\0old.ts\0?? x y.txt\0D  gone\0')).toEqual({ changed: ['a.ts', 'new.ts', 'gone'], untracked: ['x y.txt'] })
})

it('holdsAnother only for folders inside', () => {
  expect(holdsAnother('/w/a', ['/w/a', '/w/ab', '/w'])).toBe(false)
  expect(holdsAnother('/w/a', ['/w/a/inner'])).toBe(true)
})

describe('inspectWorktree', () => {
  const root = mkdtempSync(join(tmpdir(), 'cleanup-'))
  const repo = join(root, 'repo')
  const wt = join(root, 'wt')
  const git = (cwd: string, ...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd })
  const inspect = async () => {
    const all = await listWorktrees(repo)
    return inspectWorktree(all[1], all[0].head)
  }

  beforeAll(() => {
    execFileSync('git', ['init', '-qb', 'main', repo])
    writeFileSync(join(repo, '.gitignore'), '.env\ndeps/\n')
    writeFileSync(join(repo, 'a.txt'), 'a\n')
    git(repo, 'add', '.')
    git(repo, 'commit', '-qm', 'first')
    git(repo, 'worktree', 'add', '-qb', 'side', wt)
  })
  afterAll(() => rmSync(root, { recursive: true, force: true }))

  it('names what a removal would take, ignored files included', async () => {
    const clean = await inspect()
    expect(clean).toMatchObject({ changed: { count: 0 }, untracked: { count: 0 }, ignored: { count: 0 }, unpushed: 0, hasRemote: false, orphaned: 0 })
    writeFileSync(join(wt, 'a.txt'), 'changed\n')
    writeFileSync(join(wt, '.env'), 'SECRET\n')
    writeFileSync(join(wt, 'note.md'), 'n\n')
    const dirty = await inspect()
    expect(dirty).toMatchObject({ changed: { names: ['a.txt'] }, untracked: { names: ['note.md'] }, ignored: { names: ['.env'] } })
    expect(dirty.token).not.toBe(clean.token)
  })

  it('counts commits missing from main, and those only a detached HEAD holds', async () => {
    git(wt, 'commit', '-qam', 'second')
    expect((await inspect()).unpushed).toBe(1)
    git(wt, 'checkout', '-q', '--detach')
    git(wt, 'commit', '-qm', 'third', '--allow-empty')
    expect(await inspect()).toMatchObject({ unpushed: 2, orphaned: 1 })
  })
})
