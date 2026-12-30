import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { SearchQuery } from '../../shared/search'
import { TOO_SLOW, replaceInFiles, searchFiles } from './search'

const q = (query: string, patch: Partial<SearchQuery> = {}): SearchQuery => ({ query, regex: false, matchCase: false, wholeWord: false, include: '', exclude: '', ...patch })
let root: string
let outside: string
const file = (rel: string, content: string | Buffer) => writeFileSync(join(root, rel), content)
const text = (rel: string) => readFileSync(join(root, rel), 'utf8')

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'search-'))
  outside = mkdtempSync(join(tmpdir(), 'search-out-'))
  mkdirSync(join(root, 'src'))
  file('src/a.ts', 'const name = 1\nuse(name)\n')
  file('b.md', 'Name\n')
  file('bin.dat', Buffer.from([0, 110, 97, 109, 101]))
  writeFileSync(join(outside, 'secret.txt'), 'name\n')
  symlinkSync(join(outside, 'secret.txt'), join(root, 'link.txt'))
})
afterEach(() => {
  rmSync(root, { recursive: true, force: true })
  rmSync(outside, { recursive: true, force: true })
})

const all = ['b.md', 'bin.dat', 'gone.ts', 'link.txt', 'src/a.ts', '../escape']

describe('searchFiles', () => {
  it('lists matches by line, skipping binary, missing and linked files', async () => {
    const r = await searchFiles(root, all, q('name'))
    expect(r).toMatchObject({ total: 3, truncated: false })
    expect(r.files.map((f) => [f.path, f.count])).toEqual([['b.md', 1], ['src/a.ts', 2]])
    expect(r.files[1].matches[1]).toEqual({ line: 2, before: 'use(', hit: 'name', after: ')' })
  })

  it('stops a pattern that would run for ever', async () => {
    file('slow.txt', `${'a'.repeat(40)}b\n`)
    await expect(searchFiles(root, ['slow.txt'], q('(a+)+$', { regex: true }))).rejects.toThrow(TOO_SLOW)
  })

  it('stops after the match limit and says so', async () => {
    file('many.txt', 'x\n'.repeat(2500))
    const r = await searchFiles(root, ['many.txt', 'b.md'], q('x'))
    expect(r).toMatchObject({ total: 2500, truncated: true })
    expect(r.files[0].matches).toHaveLength(200)
  })
})

describe('replaceInFiles', () => {
  const targets = async (query: SearchQuery) => (await searchFiles(root, all, query)).files.map(({ path, mtimeMs }) => ({ path, mtimeMs }))

  it('writes the listed files only', async () => {
    const query = q('name', { matchCase: true })
    expect(replaceInFiles(root, query, 'title', await targets(query))).toEqual({ files: 1, replaced: 2, failed: [] })
    expect(text('src/a.ts')).toBe('const title = 1\nuse(title)\n')
    expect(text('b.md')).toBe('Name\n')
  })

  it('leaves a file that changed since the search', async () => {
    const list = await targets(q('name'))
    utimesSync(join(root, 'b.md'), new Date(0), new Date(0))
    const r = replaceInFiles(root, q('name'), 'x', list)
    expect(r).toMatchObject({ files: 1, failed: [{ path: 'b.md', error: 'It changed since the search' }] })
    expect(text('b.md')).toBe('Name\n')
  })

  it('never writes outside the worktree or into a file that is not UTF-8', () => {
    file('latin.txt', Buffer.from([110, 97, 109, 101, 0xe9]))
    const r = replaceInFiles(root, q('name'), 'x', ['link.txt', '../escape', 'latin.txt'].map((path) => ({ path, mtimeMs: 0 })))
    expect(r.files).toBe(0)
    expect(r.failed).toHaveLength(3)
    expect(readFileSync(join(outside, 'secret.txt'), 'utf8')).toBe('name\n')
  })
})
