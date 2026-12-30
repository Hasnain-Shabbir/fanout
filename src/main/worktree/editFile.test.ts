import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync, chmodSync, utimesSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { CHANGED_ON_DISK, EDIT_MAX_BYTES, readWorktreeFile, writeWorktreeFile } from './editFile'

let root: string
let outside: string
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'wt-edit-'))
  outside = mkdtempSync(join(tmpdir(), 'wt-out-'))
  mkdirSync(join(root, 'src'))
  mkdirSync(join(root, '.git'))
  writeFileSync(join(root, 'src/a.ts'), 'one\n')
  writeFileSync(join(root, '.git/config'), 'x')
  writeFileSync(join(outside, 'secret.txt'), 'secret')
})
afterEach(() => {
  rmSync(root, { recursive: true, force: true })
  rmSync(outside, { recursive: true, force: true })
})

describe('readWorktreeFile', () => {
  it('refuses .git in any letter case', () => {
    expect(() => readWorktreeFile(root, '.GIT/config')).toThrow()
  })
  it('reads a file inside the worktree with its mtime', () => {
    const r = readWorktreeFile(root, 'src/a.ts')
    expect(r.content).toBe('one\n')
    expect(r.mtimeMs).toBe(statSync(join(root, 'src/a.ts')).mtimeMs)
  })
  it('refuses .., absolute outside paths, symlinks out, .git and missing files', () => {
    symlinkSync(join(outside, 'secret.txt'), join(root, 'link.txt'))
    for (const p of ['../x', join(outside, 'secret.txt'), 'link.txt', '.git/config', 'nope.ts', 'src'])
      expect(() => readWorktreeFile(root, p), p).toThrow()
  })
  it('refuses binary and oversized files', () => {
    writeFileSync(join(root, 'b.bin'), Buffer.from([1, 0, 2]))
    writeFileSync(join(root, 'big.txt'), 'x'.repeat(EDIT_MAX_BYTES + 1))
    expect(() => readWorktreeFile(root, 'b.bin')).toThrow('Not a text file')
    expect(() => readWorktreeFile(root, 'big.txt')).toThrow('too large')
  })
})

describe('writeWorktreeFile', () => {
  it('saves atomically, keeps the mode, leaves no temp file', () => {
    chmodSync(join(root, 'src/a.ts'), 0o755)
    const { mtimeMs } = readWorktreeFile(root, 'src/a.ts')
    const next = writeWorktreeFile(root, 'src/a.ts', 'two\n', mtimeMs)
    expect(readFileSync(join(root, 'src/a.ts'), 'utf8')).toBe('two\n')
    expect(statSync(join(root, 'src/a.ts')).mode & 0o777).toBe(0o755)
    expect(next).toBe(statSync(join(root, 'src/a.ts')).mtimeMs)
    expect(readdirNames()).not.toContain('a.ts.' + process.pid + '.tmp')
  })
  it('refuses a stale save unless forced', () => {
    const { mtimeMs } = readWorktreeFile(root, 'src/a.ts')
    utimesSync(join(root, 'src/a.ts'), new Date(), new Date(Date.now() + 5000))
    expect(() => writeWorktreeFile(root, 'src/a.ts', 'two', mtimeMs)).toThrow(CHANGED_ON_DISK)
    expect(readFileSync(join(root, 'src/a.ts'), 'utf8')).toBe('one\n')
    writeWorktreeFile(root, 'src/a.ts', 'two', mtimeMs, true)
    expect(readFileSync(join(root, 'src/a.ts'), 'utf8')).toBe('two')
  })
  it('never writes outside, into .git, through a symlink out, or creates files', () => {
    symlinkSync(join(outside, 'secret.txt'), join(root, 'link.txt'))
    for (const p of ['../x', join(outside, 'secret.txt'), 'link.txt', '.git/config', 'new.ts'])
      expect(() => writeWorktreeFile(root, p, 'pwn', 0, true), p).toThrow()
    expect(readFileSync(join(outside, 'secret.txt'), 'utf8')).toBe('secret')
  })
  it('rejects non-string and oversized content', () => {
    expect(() => writeWorktreeFile(root, 'src/a.ts', 5, 0, true)).toThrow('text')
    expect(() => writeWorktreeFile(root, 'src/a.ts', 'x'.repeat(EDIT_MAX_BYTES + 1), 0, true)).toThrow('too large')
  })
})

function readdirNames(): string[] {
  return readdirSync(join(root, 'src'))
}
