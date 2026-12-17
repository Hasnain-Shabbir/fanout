import { describe, expect, it } from 'vitest'
import { fileSearchText, parseFileQuery } from './fileQuery'
import { fuzzyRank } from './fuzzy'

describe('parseFileQuery', () => {
  it.each([
    ['app.ts', { text: 'app.ts' }],
    ['app.ts:42', { text: 'app.ts', line: 42 }],
    ['src/app.ts:42:7', { text: 'src/app.ts', line: 42 }],
    ['  app :9 ', { text: 'app ', line: 9 }],
    ['app.ts:0', { text: 'app.ts' }],
    [':42', { text: ':42' }],
    ['a:b', { text: 'a:b' }],
    ['', { text: '' }]
  ])('%j', (q, out) => expect(parseFileQuery(q)).toEqual(out))
})

describe('fileSearchText', () => {
  it('puts the file name before its folder', () => {
    expect(fileSearchText('src/main/app.ts')).toBe('app.ts src/main')
    expect(fileSearchText('README.md')).toBe('README.md')
  })
  it('ranks a file-name match above a folder-name match', () => {
    const paths = ['app/zz/other.ts', 'src/app.ts']
    expect(fuzzyRank(paths, 'app', fileSearchText)[0]).toBe('src/app.ts')
  })
})
