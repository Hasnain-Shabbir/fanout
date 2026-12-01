import { describe, expect, it } from 'vitest'
import { applyRanges, highlightLine, languageFor, parseHljs } from './syntax'
import { wordDiff } from './wordDiff'

describe('languageFor', () => {
  it('maps extensions and a few special names', () => {
    expect(languageFor('src/a/App.tsx')).toBe('typescript')
    expect(languageFor('x/y.PY')).toBe('python')
    expect(languageFor('Dockerfile')).toBe('bash')
    expect(languageFor('notes.xyz')).toBeNull()
    expect(languageFor('LICENSE')).toBeNull()
  })
})

describe('highlightLine', () => {
  it('colours keywords and strings and keeps the exact text', () => {
    const segs = highlightLine('const a = "x < y"', 'typescript')
    expect(segs.map((s) => s.text).join('')).toBe('const a = "x < y"')
    expect(segs.find((s) => s.text === 'const')?.cls).toBe('tk-kw')
    expect(segs.find((s) => s.text.includes('x < y'))?.cls).toBe('tk-str')
  })
  it('falls back to plain text', () => {
    expect(highlightLine('anything', null)).toEqual([{ text: 'anything' }])
    expect(highlightLine('', 'typescript')).toEqual([{ text: '' }])
  })
  it('never turns text into markup', () => {
    expect(parseHljs('&lt;script&gt;alert(1)&lt;/script&gt;').map((s) => s.text).join('')).toBe('<script>alert(1)</script>')
  })
})

describe('wordDiff', () => {
  it('marks only the changed word on each side', () => {
    const r = wordDiff('const total = price * 2', 'const total = price * 3')!
    expect(r.a).toEqual([[22, 23]])
    expect(r.b).toEqual([[22, 23]])
  })
  it('handles insertions and equal lines', () => {
    expect(wordDiff('a b', 'a b')).toEqual({ a: [], b: [] })
    const r = wordDiff('foo(a)', 'foo(a, b)')!
    expect(r.a).toEqual([])
    expect(r.b.length).toBeGreaterThan(0)
  })
  it('gives up on mostly different or huge lines', () => {
    expect(wordDiff('alpha beta gamma', 'one two three four')).toBeNull()
    expect(wordDiff('x '.repeat(400), 'y '.repeat(400))).toBeNull()
  })
})

describe('applyRanges', () => {
  it('splits segments at range borders and keeps classes', () => {
    const out = applyRanges([{ text: 'let ', cls: 'tk-kw' }, { text: 'value' }], [[2, 6]])
    expect(out.map((s) => `${s.text}|${s.cls ?? ''}|${s.changed ? 1 : 0}`)).toEqual(['le|tk-kw|0', 't |tk-kw|1', 'va|' + '|1', 'lue||0'])
    expect(out.map((s) => s.text).join('')).toBe('let value')
  })
  it('is a no-op without ranges', () => {
    const s = [{ text: 'a' }]
    expect(applyRanges(s, undefined)).toBe(s)
    expect(applyRanges(s, [])).toBe(s)
  })
})
