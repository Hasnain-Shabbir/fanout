import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { defaultWorkspaceDir, targetState, writeWorkspaceFile } from './workspace'

const root = mkdtempSync(join(tmpdir(), 'wt-ws-'))
afterAll(() => rmSync(root, { recursive: true, force: true }))

describe('writeWorkspaceFile', () => {
  it('creates the folder and file, leaving no temp files', () => {
    const dir = join(root, 'a/b')
    const target = join(dir, 'auth.code-workspace')
    writeWorkspaceFile(dir, target, '{"folders":[]}\n', false)
    expect(readFileSync(target, 'utf8')).toBe('{"folders":[]}\n')
    expect(readdirSync(dir)).toEqual(['auth.code-workspace'])
  })

  it('never overwrites silently, and the original survives', () => {
    const dir = join(root, 'c')
    const target = join(dir, 'x.code-workspace')
    writeWorkspaceFile(dir, target, 'ONE', false)
    expect(() => writeWorkspaceFile(dir, target, 'TWO', false)).toThrow(/already exists/)
    expect(readFileSync(target, 'utf8')).toBe('ONE')
    expect(readdirSync(dir)).toEqual(['x.code-workspace'])
  })

  it('overwrites only with the explicit flag, atomically', () => {
    const dir = join(root, 'd')
    const target = join(dir, 'x.code-workspace')
    writeWorkspaceFile(dir, target, 'ONE', false)
    writeWorkspaceFile(dir, target, 'TWO', true)
    expect(readFileSync(target, 'utf8')).toBe('TWO')
    expect(readdirSync(dir)).toEqual(['x.code-workspace'])
  })

  it('refuses a symlink or directory at the target, even with overwrite', () => {
    const dir = join(root, 'e')
    mkdirSync(dir)
    const victim = join(root, 'victim.txt')
    writeFileSync(victim, 'SAFE')
    symlinkSync(victim, join(dir, 'l.code-workspace'))
    mkdirSync(join(dir, 'd.code-workspace'))
    expect(() => writeWorkspaceFile(dir, join(dir, 'l.code-workspace'), 'X', true)).toThrow(/symlink/)
    expect(() => writeWorkspaceFile(dir, join(dir, 'd.code-workspace'), 'X', true)).toThrow(/not a regular file/)
    expect(readFileSync(victim, 'utf8')).toBe('SAFE')
  })

  it('targetState reports missing/file', () => {
    expect(targetState(join(root, 'nope.code-workspace'))).toBe('missing')
    expect(existsSync(join(root, 'a/b/auth.code-workspace'))).toBe(true)
    expect(targetState(join(root, 'a/b/auth.code-workspace'))).toBe('file')
  })

  it('the default folder is under the app data dir', () => {
    expect(defaultWorkspaceDir('/data/wt-claude')).toBe('/data/wt-claude/workspaces')
  })
})
