import { describe, expect, it } from 'vitest'
import { buildPattern, matchLine, pathFilter, replaceContent, validateQuery, type SearchQuery } from './search'

const q = (query: string, patch: Partial<SearchQuery> = {}): SearchQuery => ({ query, regex: false, matchCase: false, wholeWord: false, include: '', exclude: '', ...patch })
const found = (line: string, query: SearchQuery) => matchLine(line, buildPattern(query)).map((m) => `${m.index}:${m.text}`)

describe('matching', () => {
  it('takes plain text literally and ignores case unless asked', () => {
    expect(found('a.b A.B axb', q('a.b'))).toEqual(['0:a.b', '4:A.B'])
    expect(found('a.b A.B', q('a.b', { matchCase: true }))).toEqual(['0:a.b'])
  })

  it('matches whole words, also next to punctuation', () => {
    expect(found('log logger (log) catalog', q('log', { wholeWord: true }))).toEqual(['0:log', '12:log'])
    expect(found('f(x) af(x)', q('f(x)', { wholeWord: true }))).toEqual(['0:f(x)'])
  })

  it('runs regular expressions and skips empty matches', () => {
    expect(found('v1 v22', q('v\\d+', { regex: true }))).toEqual(['0:v1', '3:v22'])
    expect(found('abc', q('x*', { regex: true }))).toEqual([])
    expect(() => buildPattern(q('(', { regex: true }))).toThrow('Not a valid regular expression')
  })
})

describe('replacing', () => {
  const run = (content: string, query: SearchQuery, to: string) => replaceContent(content, buildPattern(query), to, query.regex)

  it('keeps line endings and counts matches', () => {
    expect(run('one two\r\ntwo\n', q('two'), 'three')).toEqual({ content: 'one three\r\nthree\n', count: 2 })
  })

  it('expands groups for a regular expression only', () => {
    expect(run('get(a) get(b)', q('get\\((\\w)\\)', { regex: true }), 'read[$1]').content).toBe('read[a] read[b]')
    expect(run('cost', q('cost'), '$1 $&').content).toBe('$1 $&')
  })

  it('handles anchors and lookarounds as they matched', () => {
    expect(run('ab ab\n', q('^ab', { regex: true }), 'x').content).toBe('x ab\n')
    expect(run('foobar foobaz', q('foo(?=bar)', { regex: true }), '[$&]').content).toBe('[foo]bar foobaz')
    expect(run('end\r\n', q('end$', { regex: true }), 'stop').content).toBe('stop\r\n')
  })

  it('previews exactly what it will write', () => {
    const query = q('(a+)', { regex: true })
    expect(matchLine('xaay', buildPattern(query), '<$1>', true)).toEqual([{ index: 1, text: 'aa', to: '<aa>' }])
  })
})

describe('pathFilter', () => {
  const paths = ['src/a.ts', 'src/a.test.ts', 'src/ui/b.tsx', 'docs/src/c.md', 'readme.md']
  const pick = (include: string, exclude = '') => paths.filter(pathFilter(include, exclude))

  it('takes everything without filters', () => expect(pick('')).toEqual(paths))
  it('matches names, folders and paths from the root', () => {
    expect(pick('*.md')).toEqual(['docs/src/c.md', 'readme.md'])
    expect(pick('src')).toEqual(['src/a.ts', 'src/a.test.ts', 'src/ui/b.tsx', 'docs/src/c.md'])
    expect(pick('./src/ui/')).toEqual(['src/ui/b.tsx'])
    expect(pick('src/**/*.{ts,tsx}', '*.test.ts')).toEqual(['src/a.ts', 'src/ui/b.tsx'])
  })
})

it('validateQuery refuses an empty or oversized query', () => {
  expect(() => validateQuery(q(''))).toThrow()
  expect(() => validateQuery(q('a'.repeat(1001)))).toThrow()
  expect(validateQuery({ ...q('a'), regex: 'yes' })).toMatchObject({ regex: false })
})
