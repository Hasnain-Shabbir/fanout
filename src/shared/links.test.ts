import { describe, expect, it } from 'vitest'
import { findFileLinks, gotoArg } from './links'

const texts = (s: string) => findFileLinks(s).map((m) => m.text)

describe('findFileLinks', () => {
  it('finds path, path:line and path:line:col', () => {
    expect(findFileLinks('src/app.ts')[0]).toEqual({ start: 0, end: 10, text: 'src/app.ts', path: 'src/app.ts' })
    expect(findFileLinks('src/app.ts:12')[0]).toEqual({ start: 0, end: 13, text: 'src/app.ts:12', path: 'src/app.ts', line: 12 })
    expect(findFileLinks('src/app.ts:12:5')[0]).toMatchObject({ path: 'src/app.ts', line: 12, col: 5, text: 'src/app.ts:12:5' })
  })
  it('reports exact ranges inside a longer line', () => {
    const line = '  ✗ error in src/lib/x.tsx:40:7 - bad'
    const [m] = findFileLinks(line)
    expect(line.slice(m.start, m.end)).toBe('src/lib/x.tsx:40:7')
  })
  it('handles relative, dotted and absolute prefixes', () => {
    expect(texts('./a.ts ../b/c.js /abs/path/d.py ../../e.md')).toEqual(['./a.ts', '../b/c.js', '/abs/path/d.py', '../../e.md'])
  })
  it('handles dotted names, dashes, @ and multi-dot extensions', () => {
    expect(texts('node_modules/@scope/pkg-x/index.d.ts:3 and file.test.tsx and archive.tar.gz')).toEqual(['node_modules/@scope/pkg-x/index.d.ts:3', 'file.test.tsx', 'archive.tar.gz'])
  })
  it('does not swallow trailing punctuation or wrappers', () => {
    expect(texts('see src/a.ts.')).toEqual(['src/a.ts'])
    expect(texts('(src/a.ts:9), "src/b.ts:1:2";')).toEqual(['src/a.ts:9', 'src/b.ts:1:2'])
    expect(texts('src/a.ts:12: error TS1')).toEqual(['src/a.ts:12'])
    expect(texts('at fn (src/a.ts:12:3)')).toEqual(['src/a.ts:12:3'])
  })
  it('ignores URLs, versions, plain words and dot runs', () => {
    expect(texts('https://example.com/a/b.ts and http://x.io/y.js')).toEqual([])
    expect(texts('version 1.2.3 and 3.14 ... wait..')).toEqual([])
    expect(texts('nothing to see here, just words')).toEqual([])
  })
  it('does not match inside a longer identifier or after a colon-glued token', () => {
    expect(texts('foo:bar/baz.ts')).toEqual([])
  })
  it('drops a zero line number rather than passing :0 to the editor', () => {
    expect(findFileLinks('a.ts:0')[0]).toMatchObject({ path: 'a.ts', text: 'a.ts:0' })
    expect(findFileLinks('a.ts:0')[0].line).toBeUndefined()
  })
  it('never loops or throws on junk and huge lines', () => {
    expect(findFileLinks('x'.repeat(10000))).toEqual([])
    expect(() => findFileLinks('\u0000\u001b[31m ../.. . .. //// ::: a.b:1:2:3')).not.toThrow()
  })
})

describe('gotoArg', () => {
  it('builds the code -g argument', () => {
    expect(gotoArg('/w/a.ts')).toBe('/w/a.ts')
    expect(gotoArg('/w/a.ts', 3)).toBe('/w/a.ts:3')
    expect(gotoArg('/w/a.ts', 3, 9)).toBe('/w/a.ts:3:9')
  })
})
