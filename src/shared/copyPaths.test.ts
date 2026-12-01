import { describe, expect, it } from 'vitest'
import { DEFAULT_COPY_PATHS, segmentMatcher, validateCopyPatterns } from './copyPaths'

describe('validateCopyPatterns', () => {
  it('accepts the usual suspects and trims / dedupes / drops blanks', () => {
    expect(validateCopyPatterns(['.env*', ' .claude/ ', '.agents', '', '.agents', 'config/local.json'])).toEqual({ ok: true, value: ['.env*', '.claude', '.agents', 'config/local.json'] })
    expect(validateCopyPatterns([...DEFAULT_COPY_PATHS]).ok).toBe(true)
  })
  it('rejects absolute, home, traversal and .git', () => {
    for (const bad of ['/etc/passwd', '~/x', '../secret', 'a/../b', 'a//b', './a', '.git', 'x/.GIT/config']) expect(validateCopyPatterns([bad]).ok, bad).toBe(false)
  })
  it('wildcards: one * in the last segment only, never bare', () => {
    expect(validateCopyPatterns(['.env*']).ok).toBe(true)
    expect(validateCopyPatterns(['*.local']).ok).toBe(true)
    for (const bad of ['*', 'a*/b', '**', 'a*b*c', 'a/*']) expect(validateCopyPatterns([bad]).ok, bad).toBe(false)
  })
  it('rejects odd characters, control characters, wrong types and too many entries', () => {
    for (const bad of ['a\nb', 'a;b', 'a$b', 'a`b`', 'a?b', 'a[b]', 'a\\b']) expect(validateCopyPatterns([bad]).ok, bad).toBe(false)
    expect(validateCopyPatterns([5]).ok).toBe(false)
    expect(validateCopyPatterns('x').ok).toBe(false)
    expect(validateCopyPatterns(Array.from({ length: 31 }, (_, i) => `f${i}`)).ok).toBe(false)
  })
})

describe('segmentMatcher', () => {
  it('matches exact names and a single wildcard', () => {
    expect(segmentMatcher('.env')('.env')).toBe(true)
    expect(segmentMatcher('.env')('.env.local')).toBe(false)
    const m = segmentMatcher('.env*')
    expect(['.env', '.env.local', '.envrc'].every(m)).toBe(true)
    expect(m('env')).toBe(false)
    expect(segmentMatcher('*.local')('a.local')).toBe(true)
    expect(segmentMatcher('a*b')('ab')).toBe(true)
    expect(segmentMatcher('a*b')('a')).toBe(false)
  })
})
