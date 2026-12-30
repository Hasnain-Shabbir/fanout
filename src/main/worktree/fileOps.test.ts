import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { emptyDirs } from './emptyDirs'
import { assertNoRepoInside, createFile, createFolder, duplicateEntry, entryPath, renameEntry } from './fileOps'

let root: string
let outside: string
const at = (rel: string) => join(root, rel)
const read = (rel: string) => readFileSync(at(rel), 'utf8')

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'wt-ops-'))
  outside = mkdtempSync(join(tmpdir(), 'wt-out-'))
  mkdirSync(at('src'))
  mkdirSync(at('.git'))
  writeFileSync(at('src/a.ts'), 'one\n')
  writeFileSync(at('b.ts'), 'two\n')
  writeFileSync(join(outside, 'secret.txt'), 'secret')
  symlinkSync(outside, at('out'))
})
afterEach(() => {
  rmSync(root, { recursive: true, force: true })
  rmSync(outside, { recursive: true, force: true })
})

const BAD = ['../x', 'src/../../x', '/etc/x', 'src//x', '.git/x', '.GIT/x', 'src/.Git', 'out/x', 'a\u0000b', '']

describe('path rules', () => {
  it.each(BAD)('refuses %j everywhere', async (rel) => {
    expect(() => createFile(root, rel)).toThrow()
    expect(() => createFolder(root, rel)).toThrow()
    expect(() => entryPath(root, rel)).toThrow()
    await expect(renameEntry(root, 'b.ts', rel)).rejects.toThrow()
    await expect(duplicateEntry(root, rel)).rejects.toThrow()
    expect(read('b.ts')).toBe('two\n')
    expect(readdirSync(outside)).toEqual(['secret.txt'])
  })
  it('treats a link as the link, not its target', () => {
    expect(entryPath(root, 'out').endsWith('/out')).toBe(true)
  })
})

describe('create', () => {
  it('makes files and folders, with missing parents', () => {
    createFile(root, 'deep/er/new.ts', 'x')
    createFolder(root, 'empty')
    expect(read('deep/er/new.ts')).toBe('x')
    expect(existsSync(at('empty'))).toBe(true)
  })
  it('never overwrites', () => {
    expect(() => createFile(root, 'b.ts')).toThrow('already exists')
    expect(() => createFolder(root, 'src')).toThrow('already exists')
    expect(read('b.ts')).toBe('two\n')
  })
})

describe('renameEntry', () => {
  it('renames and moves', async () => {
    await renameEntry(root, 'b.ts', 'src/c.ts')
    await renameEntry(root, 'src', 'lib')
    expect(read('lib/c.ts')).toBe('two\n')
  })
  it('allows a change of letter case only', async () => {
    await renameEntry(root, 'b.ts', 'B.ts')
    expect(readdirSync(root)).toContain('B.ts')
  })
  it('never overwrites, not even an empty folder or a different letter case', async () => {
    mkdirSync(at('empty'))
    await expect(renameEntry(root, 'b.ts', 'src/a.ts')).rejects.toThrow('already exists')
    await expect(renameEntry(root, 'src', 'empty')).rejects.toThrow('already exists')
    expect(read('src/a.ts')).toBe('one\n')
  })
  it('refuses a folder moved into itself', async () => {
    await expect(renameEntry(root, 'src', 'src/in')).rejects.toThrow('into itself')
  })
  it('leaves a folder holding a repository or worktree alone', async () => {
    mkdirSync(at('tools/wt'), { recursive: true })
    writeFileSync(at('tools/wt/.git'), 'gitdir: x')
    await expect(renameEntry(root, 'tools', 'other')).rejects.toThrow('git repository')
    await expect(assertNoRepoInside(at('tools'))).rejects.toThrow('git repository')
  })
})

describe('duplicateEntry', () => {
  it('copies beside the original under a free name', async () => {
    expect(await duplicateEntry(root, 'src/a.ts')).toBe('src/a copy.ts')
    expect(await duplicateEntry(root, 'src/a.ts')).toBe('src/a copy 2.ts')
    expect(read('src/a copy 2.ts')).toBe('one\n')
  })
  it('copies a folder without any .git inside it', async () => {
    mkdirSync(at('src/.git'))
    expect(await duplicateEntry(root, 'src')).toBe('src copy')
    expect(readdirSync(at('src copy'))).toEqual(['a.ts'])
  })
})

describe('emptyDirs', () => {
  it('lists folders with no listed files, skipping ignored ones, repositories and .git', async () => {
    mkdirSync(at('new/inner'), { recursive: true })
    mkdirSync(at('node_modules/x'), { recursive: true })
    mkdirSync(at('nested/.git'), { recursive: true })
    expect((await emptyDirs(root, ['b.ts', 'src/a.ts'], new Set(['node_modules']))).sort()).toEqual(['new', 'new/inner'])
  })
})
