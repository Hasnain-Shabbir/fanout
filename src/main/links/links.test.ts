import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { isInside, relativeInsideWorktree, resolveInsideWorktree } from './links'

describe('isInside (pure)', () => {
  it('accepts the root and descendants', () => {
    expect(isInside('/w/wt', '/w/wt')).toBe(true)
    expect(isInside('/w/wt', '/w/wt/src/a.ts')).toBe(true)
    expect(isInside('/w/wt/', '/w/wt/a')).toBe(true)
  })
  it('rejects siblings that share a prefix, parents and unrelated paths', () => {
    expect(isInside('/w/wt', '/w/wt-evil/a.ts')).toBe(false)
    expect(isInside('/w/wt', '/w/wtx')).toBe(false)
    expect(isInside('/w/wt', '/w')).toBe(false)
    expect(isInside('/w/wt', '/etc/passwd')).toBe(false)
  })
})

let root: string
let wt: string
let outside: string
beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'wt-links-')))
  wt = join(root, 'wt')
  outside = join(root, 'wt-evil')
  mkdirSync(join(wt, 'src'), { recursive: true })
  mkdirSync(outside)
  writeFileSync(join(wt, 'src/a.ts'), 'x')
  writeFileSync(join(wt, 'top.md'), 'x')
  writeFileSync(join(outside, 'secret.txt'), 's')
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

describe('resolveInsideWorktree (real fs, temp dirs)', () => {
  it('resolves relative and absolute paths to existing files inside', () => {
    expect(resolveInsideWorktree(wt, 'src/a.ts')).toBe(join(wt, 'src/a.ts'))
    expect(resolveInsideWorktree(wt, './top.md')).toBe(join(wt, 'top.md'))
    expect(resolveInsideWorktree(wt, join(wt, 'src/a.ts'))).toBe(join(wt, 'src/a.ts'))
    expect(resolveInsideWorktree(wt, 'src/../top.md')).toBe(join(wt, 'top.md')) // .. that stays inside is fine
  })
  it('rejects .. escapes, including into a prefix-sharing sibling', () => {
    expect(resolveInsideWorktree(wt, '../wt-evil/secret.txt')).toBeNull()
    expect(resolveInsideWorktree(wt, 'src/../../wt-evil/secret.txt')).toBeNull()
    expect(resolveInsideWorktree(wt, '../../../../../../etc/passwd')).toBeNull()
  })
  it('rejects absolute paths outside', () => {
    expect(resolveInsideWorktree(wt, join(outside, 'secret.txt'))).toBeNull()
    expect(resolveInsideWorktree(wt, '/etc/passwd')).toBeNull()
  })
  it('rejects a symlink inside the worktree that points outside (file and directory)', () => {
    symlinkSync(join(outside, 'secret.txt'), join(wt, 'link.txt'))
    symlinkSync(outside, join(wt, 'linkdir'))
    expect(resolveInsideWorktree(wt, 'link.txt')).toBeNull()
    expect(resolveInsideWorktree(wt, 'linkdir/secret.txt')).toBeNull()
  })
  it('allows a symlink that stays inside', () => {
    symlinkSync(join(wt, 'src/a.ts'), join(wt, 'alias.ts'))
    expect(resolveInsideWorktree(wt, 'alias.ts')).toBe(join(wt, 'src/a.ts'))
  })
  it('rejects missing files, directories, empty/NUL/huge input and ~ paths', () => {
    expect(resolveInsideWorktree(wt, 'nope.ts')).toBeNull()
    expect(resolveInsideWorktree(wt, 'src')).toBeNull()
    expect(resolveInsideWorktree(wt, '')).toBeNull()
    expect(resolveInsideWorktree(wt, 'src/a.ts\0.png')).toBeNull()
    expect(resolveInsideWorktree(wt, 'a/'.repeat(600))).toBeNull()
    expect(resolveInsideWorktree(wt, '~/x.ts')).toBeNull()
    expect(resolveInsideWorktree(join(root, 'missing-root'), 'a.ts')).toBeNull()
  })
  it('works when the worktree root itself is reached through a symlink', () => {
    const viaLink = join(root, 'wt-link')
    symlinkSync(wt, viaLink)
    expect(resolveInsideWorktree(viaLink, 'src/a.ts')).toBe(join(wt, 'src/a.ts'))
  })
})

describe('relativeInsideWorktree', () => {
  it('gives the worktree-relative path of a real file inside, even through a symlinked root', () => {
    expect(relativeInsideWorktree(wt, join(wt, 'src/a.ts'))).toBe('src/a.ts')
    expect(relativeInsideWorktree(wt, './top.md')).toBe('top.md')
    const viaLink = join(root, 'wt-link2')
    symlinkSync(wt, viaLink)
    expect(relativeInsideWorktree(viaLink, 'src/a.ts')).toBe('src/a.ts')
  })
  it('refuses anything resolveInsideWorktree refuses', () => {
    expect(relativeInsideWorktree(wt, '../wt-evil/secret.txt')).toBeNull()
    expect(relativeInsideWorktree(wt, 'nope.ts')).toBeNull()
  })
})
