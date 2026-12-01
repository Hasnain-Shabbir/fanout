import { describe, expect, it } from 'vitest'
import { annotateWordDiff, parsePatch, toSplit } from './diff'

const PATCH = [
  'diff --git a/keep.txt b/keep.txt',
  'index 1111111..2222222 100644',
  '--- a/keep.txt',
  '+++ b/keep.txt',
  '@@ -1,3 +1,4 @@ function demo()',
  ' one',
  '-two',
  '+TWO',
  ' three',
  '+four',
  '\\ No newline at end of file',
  ''
].join('\n')

describe('parsePatch', () => {
  it('numbers old/new lines per hunk and drops noisy headers', () => {
    const l = parsePatch(PATCH)
    expect(l.map((x) => x.kind)).toEqual(['hunk', 'ctx', 'del', 'add', 'ctx', 'add', 'note'])
    expect(l[0]).toMatchObject({ text: 'function demo()', oldNo: 1, newNo: 1 })
    expect(l[1]).toMatchObject({ text: 'one', oldNo: 1, newNo: 1 })
    expect(l[2]).toMatchObject({ text: 'two', oldNo: 2 })
    expect(l[3]).toMatchObject({ text: 'TWO', newNo: 2 })
    expect(l[4]).toMatchObject({ text: 'three', oldNo: 3, newNo: 3 })
    expect(l[5]).toMatchObject({ text: 'four', newNo: 4 })
    expect(l[6].text).toBe('No newline at end of file')
  })
  it('keeps rename / mode info and handles hunks without counts', () => {
    const l = parsePatch('diff --git a/a b/b\nsimilarity index 90%\nrename from a\nrename to b\n@@ -1 +1 @@\n-x\n+y\n')
    expect(l.map((x) => x.kind)).toEqual(['meta', 'meta', 'meta', 'hunk', 'del', 'add'])
  })
  it('a line starting with +++ or --- inside a hunk is content, not a header', () => {
    const l = parsePatch('@@ -1,2 +1,2 @@\n----\n++++\n')
    expect(l.map((x) => [x.kind, x.text])).toEqual([['hunk', ''], ['del', '---'], ['add', '+++']])
  })
  it('empty or header-only patches give no lines', () => {
    expect(parsePatch('')).toEqual([])
    expect(parsePatch('diff --git a/x b/x\nindex 1..2\n')).toEqual([])
  })
  it('binary notice is kept as meta', () => {
    expect(parsePatch('diff --git a/x b/x\nBinary files a/x and b/x differ\n').map((x) => x.kind)).toEqual(['meta'])
  })
})

describe('toSplit', () => {
  it('pairs deletions with additions, pads uneven blocks and mirrors context', () => {
    const rows = toSplit(parsePatch(PATCH))
    expect(rows.map((r) => (r.span ? 'span' : `${r.left?.text ?? '∅'}|${r.right?.text ?? '∅'}`))).toEqual(['span', 'one|one', 'two|TWO', 'three|three', '∅|four', 'span'])
  })
  it('more deletions than additions', () => {
    const rows = toSplit(parsePatch('@@ -1,3 +1,1 @@\n-a\n-b\n-c\n+z\n'))
    expect(rows.slice(1).map((r) => `${r.left?.text ?? '∅'}|${r.right?.text ?? '∅'}`)).toEqual(['a|z', 'b|∅', 'c|∅'])
  })
})

describe('annotateWordDiff', () => {
  it('marks the changed characters of a paired del/add line and nothing else', () => {
    const lines = annotateWordDiff(parsePatch('@@ -1,3 +1,3 @@\n keep\n-const n = 1\n+const n = 2\n tail\n'))
    const del = lines.find((l) => l.kind === 'del')!
    const add = lines.find((l) => l.kind === 'add')!
    expect(del.ranges).toEqual([[10, 11]])
    expect(add.ranges).toEqual([[10, 11]])
    expect(lines.filter((l) => l.kind === 'ctx').every((l) => !l.ranges)).toBe(true)
  })
  it('leaves unpaired lines alone', () => {
    const lines = annotateWordDiff(parsePatch('@@ -1,2 +1,1 @@\n-gone one\n-gone two\n+new\n'))
    expect(lines.filter((l) => l.kind === 'del')[1].ranges).toBeUndefined()
  })
})
