import { mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync, readFileSync, existsSync, utimesSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { CHANGED_ON_DISK, createGroupFile, deleteGroupFile, listGroupFiles, readGroupFile, writeGroupFile } from './files'

let dir: string
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'gfiles-'))
  mkdirSync(join(dir, 'decisions'))
  mkdirSync(join(dir, 'scope'))
  writeFileSync(join(dir, 'BRIEF.md'), '# brief')
  writeFileSync(join(dir, 'GROUP.md'), '# generated')
  writeFileSync(join(dir, 'scope/SCOPE-INDEX.md'), '# copy')
  writeFileSync(join(dir, 'decisions/0001-a.md'), '# adr')
  writeFileSync(join(dir, 'image.png'), 'x')
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

describe('group files', () => {
  it('lists text files and flags the read-only ones', () => {
    const l = listGroupFiles(dir)
    expect(l.map((e) => e.rel)).toEqual(['BRIEF.md', 'decisions/0001-a.md', 'GROUP.md', 'scope/SCOPE-INDEX.md'])
    expect(Object.fromEntries(l.map((e) => [e.rel, e.editable]))).toMatchObject({ 'BRIEF.md': true, 'GROUP.md': false, 'scope/SCOPE-INDEX.md': false })
  })
  it('reads and saves with the loaded mtime', () => {
    const r = readGroupFile(dir, 'BRIEF.md')
    expect(r.content).toBe('# brief')
    writeGroupFile(dir, 'BRIEF.md', '# new', r.mtimeMs)
    expect(readFileSync(join(dir, 'BRIEF.md'), 'utf8')).toBe('# new')
  })
  it('refuses a save when the file changed on disk, unless forced', () => {
    const r = readGroupFile(dir, 'BRIEF.md')
    writeFileSync(join(dir, 'BRIEF.md'), '# claude wrote this')
    utimesSync(join(dir, 'BRIEF.md'), new Date(), new Date(Date.now() + 5000))
    expect(() => writeGroupFile(dir, 'BRIEF.md', 'mine', r.mtimeMs)).toThrow(CHANGED_ON_DISK)
    expect(readFileSync(join(dir, 'BRIEF.md'), 'utf8')).toBe('# claude wrote this')
    writeGroupFile(dir, 'BRIEF.md', 'mine', r.mtimeMs, true)
    expect(readFileSync(join(dir, 'BRIEF.md'), 'utf8')).toBe('mine')
  })
  it('never writes the generated file or the scope copies', () => {
    const m = readGroupFile(dir, 'GROUP.md').mtimeMs
    expect(() => writeGroupFile(dir, 'GROUP.md', 'x', m)).toThrow(/read-only/)
    expect(() => writeGroupFile(dir, 'scope/SCOPE-INDEX.md', 'x', 0)).toThrow(/read-only/)
    expect(() => deleteGroupFile(dir, 'scope/SCOPE-INDEX.md')).toThrow(/read-only/)
    expect(() => createGroupFile(dir, 'scope/new.md')).toThrow(/read-only/)
  })
  it('creates files with folders, never overwriting', () => {
    createGroupFile(dir, 'design/erd.mmd', 'erDiagram')
    expect(readFileSync(join(dir, 'design/erd.mmd'), 'utf8')).toBe('erDiagram')
    expect(() => createGroupFile(dir, 'design/erd.mmd')).toThrow(/already exists/)
    expect(() => createGroupFile(dir, '../out.md')).toThrow()
  })
  it('deletes an editable file', () => {
    deleteGroupFile(dir, 'decisions/0001-a.md')
    expect(existsSync(join(dir, 'decisions/0001-a.md'))).toBe(false)
  })
  it('refuses symlinks (file or folder) and binary or oversized content', () => {
    const outside = mkdtempSync(join(tmpdir(), 'gout-'))
    writeFileSync(join(outside, 'secret.md'), 'secret')
    symlinkSync(join(outside, 'secret.md'), join(dir, 'link.md'))
    symlinkSync(outside, join(dir, 'linkdir'))
    expect(() => readGroupFile(dir, 'link.md')).toThrow(/symlink/)
    expect(() => createGroupFile(dir, 'linkdir/x.md')).toThrow(/symlink/)
    expect(listGroupFiles(dir).some((e) => e.rel.startsWith('link'))).toBe(false)
    writeFileSync(join(dir, 'bin.md'), Buffer.from([65, 0, 66]))
    expect(() => readGroupFile(dir, 'bin.md')).toThrow(/text/)
    expect(() => createGroupFile(dir, 'big.md', 'a'.repeat(600 * 1024))).toThrow(/too large/)
    rmSync(outside, { recursive: true, force: true })
  })
})
