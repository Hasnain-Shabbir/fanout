import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { copyAdrs, groupDirOf, removeGroupFolder, scaffoldGroupFolder, writeGroupDoc } from './folder'
import { slugifyGroupName, uniqueSlug } from '../../shared/groupTemplates'

let data: string
beforeEach(() => {
  data = mkdtempSync(join(tmpdir(), 'wt-group-'))
})
afterEach(() => rmSync(data, { recursive: true, force: true }))

describe('slugs', () => {
  it('turn a name into a safe folder name and stay unique', () => {
    expect(slugifyGroupName('F01 Auth / Onboarding!')).toBe('f01-auth-onboarding')
    expect(slugifyGroupName('???')).toBe('group')
    expect(slugifyGroupName('x'.repeat(80)).length).toBeLessThanOrEqual(40)
    expect(uniqueSlug('Auth', ['auth'])).toBe('auth-2')
    expect(uniqueSlug('Auth', ['auth', 'auth-2'])).toBe('auth-3')
  })
  it('groupDirOf refuses anything that is not a plain slug', () => {
    for (const bad of ['../x', 'a/b', '', '.hidden', 'A', 'a b', '-x']) expect(() => groupDirOf(data, bad)).toThrow()
    expect(groupDirOf(data, 'auth')).toBe(join(data, 'groups', 'auth'))
  })
})

describe('scaffoldGroupFolder', () => {
  const roles = [{ role: 'Frontend', label: 'web / auth-fe', path: '/w/fe' }, { role: 'Backend', label: 'api / auth-be', path: '/w/be' }]
  it('writes the starter files once and never overwrites what the sessions wrote', () => {
    const dir = groupDirOf(data, 'auth')
    const created = scaffoldGroupFolder(dir, 'F01 Auth', roles)
    expect(created.sort()).toEqual(['BRIEF.md', 'CONTRACT.md', 'GROUP.md', 'IMPLEMENTED.md', 'LOG.md', 'decisions/README.md'])
    writeFileSync(join(dir, 'BRIEF.md'), 'MY BRIEF')
    expect(scaffoldGroupFolder(dir, 'F01 Auth', roles)).toEqual([])
    expect(readFileSync(join(dir, 'BRIEF.md'), 'utf8')).toBe('MY BRIEF')
  })
  it('GROUP.md names the members, the files and the one-writer rule', () => {
    const dir = groupDirOf(data, 'auth')
    scaffoldGroupFolder(dir, 'F01 Auth', roles)
    const g = readFileSync(join(dir, 'GROUP.md'), 'utf8')
    expect(g).toContain('# Group: F01 Auth')
    expect(g).toContain('**Frontend**: web / auth-fe')
    expect(g).toContain('scope/SCOPE-INDEX.md')
    expect(g).toMatch(/One writer per file/)
    writeGroupDoc(dir, 'Renamed', roles)
    expect(readFileSync(join(dir, 'GROUP.md'), 'utf8')).toContain('# Group: Renamed')
  })
  it('GROUP.md stays small (it is read by every session)', () => {
    const dir = groupDirOf(data, 'auth')
    scaffoldGroupFolder(dir, 'F01 Auth', roles)
    expect(readFileSync(join(dir, 'GROUP.md'), 'utf8').length / 4).toBeLessThan(900)
  })
})

describe('removeGroupFolder', () => {
  it('deletes only the group folder', () => {
    const dir = groupDirOf(data, 'auth')
    scaffoldGroupFolder(dir, 'x', [])
    mkdirSync(join(data, 'groups', 'other'))
    expect(removeGroupFolder(data, 'auth')).toBe(true)
    expect(existsSync(dir)).toBe(false)
    expect(existsSync(join(data, 'groups', 'other'))).toBe(true)
    expect(removeGroupFolder(data, 'auth')).toBe(false)
  })
  it('refuses a bad slug and a symlinked folder', () => {
    expect(() => removeGroupFolder(data, '../x')).toThrow()
    const target = mkdtempSync(join(tmpdir(), 'wt-keep-'))
    mkdirSync(join(data, 'groups'))
    symlinkSync(target, join(data, 'groups', 'link'))
    expect(() => removeGroupFolder(data, 'link')).toThrow()
    expect(existsSync(target)).toBe(true)
    rmSync(target, { recursive: true, force: true })
  })
})

describe('copyAdrs', () => {
  const setup = () => {
    const dir = groupDirOf(data, 'auth')
    scaffoldGroupFolder(dir, 'x', [])
    const dest = join(data, 'kept')
    mkdirSync(dest)
    return { dir, dest }
  }
  it('copies the ADRs, not the README or other files', () => {
    const { dir, dest } = setup()
    writeFileSync(join(dir, 'decisions/001-session-timeout.md'), '# 001\nbody')
    writeFileSync(join(dir, 'decisions/002-tokens.md'), '# 002')
    writeFileSync(join(dir, 'decisions/notes.txt'), 'not an adr')
    const r = copyAdrs(dir, dest)
    expect(r.copied).toEqual(['001-session-timeout.md', '002-tokens.md'])
    expect(readFileSync(join(dest, '001-session-timeout.md'), 'utf8')).toBe('# 001\nbody')
    expect(existsSync(join(dest, 'README.md'))).toBe(false)
    expect(existsSync(join(dest, 'notes.txt'))).toBe(false)
  })
  it('never overwrites an ADR that is already there', () => {
    const { dir, dest } = setup()
    writeFileSync(join(dir, 'decisions/001-a.md'), 'NEW')
    writeFileSync(join(dest, '001-a.md'), 'KEEP')
    const r = copyAdrs(dir, dest)
    expect(r).toEqual({ copied: [], skipped: ['001-a.md'] })
    expect(readFileSync(join(dest, '001-a.md'), 'utf8')).toBe('KEEP')
  })
  it('skips symlinks, refuses the group folder itself and handles a missing decisions folder', () => {
    const { dir, dest } = setup()
    writeFileSync(join(data, 'secret.md'), 'S')
    symlinkSync(join(data, 'secret.md'), join(dir, 'decisions/003-link.md'))
    expect(copyAdrs(dir, dest).copied).toEqual([])
    expect(() => copyAdrs(dir, join(dir, 'decisions'))).toThrow()
    rmSync(join(dir, 'decisions'), { recursive: true })
    expect(copyAdrs(dir, dest)).toEqual({ copied: [], skipped: [] })
  })
})
