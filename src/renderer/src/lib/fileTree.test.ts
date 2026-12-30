import { describe, expect, it } from 'vitest'
import { ancestorsOf, buildTree, changedFolders, visibleRows, movedPath } from './fileTree'

describe('buildTree / visibleRows', () => {
  const t = buildTree(['src/b.ts', 'README.md', 'src/a/x.ts', 'src/a/y.ts', 'Zed.txt', 'src/A.ts'])
  it('puts folders first and sorts names case-insensitively', () => {
    expect(t.children.map((c) => c.name)).toEqual(['src', 'README.md', 'Zed.txt'])
    expect(t.children[0].children.map((c) => c.name)).toEqual(['a', 'A.ts', 'b.ts'])
  })
  it('shows children only of open folders', () => {
    expect(visibleRows(t, new Set()).map((r) => r.node.path)).toEqual(['src', 'README.md', 'Zed.txt'])
    const rows = visibleRows(t, new Set(['src', 'src/a']))
    expect(rows.map((r) => `${r.depth}:${r.node.path}`)).toEqual(['0:src', '1:src/a', '2:src/a/x.ts', '2:src/a/y.ts', '1:src/A.ts', '1:src/b.ts', '0:README.md', '0:Zed.txt'])
  })
  it('handles an empty list', () => {
    expect(visibleRows(buildTree([]), new Set())).toEqual([])
  })
})

describe('folders of changed files', () => {
  it('lists every ancestor, never the file itself', () => {
    expect([...changedFolders({ 'a/b/c.ts': 'M', 'top.ts': 'A' })].sort()).toEqual(['a', 'a/b'])
    expect([...ancestorsOf(['x/y/z.ts'])].sort()).toEqual(['x', 'x/y'])
  })
})

describe('movedPath', () => {
  it('rewrites the entry and what is inside it, and nothing that only shares a prefix', () => {
    expect(movedPath('src', 'src', 'lib')).toBe('lib')
    expect(movedPath('src/a.ts', 'src', 'lib')).toBe('lib/a.ts')
    expect(movedPath('src-old/a.ts', 'src', 'lib')).toBeNull()
  })
})

describe('buildTree with empty folders', () => {
  it('shows them as folders', () => {
    expect(buildTree(['a.ts'], ['new/inner']).children.map((c) => [c.name, c.dir])).toEqual([['new', true], ['a.ts', false]])
  })
})
