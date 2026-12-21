import { describe, expect, it } from 'vitest'
import { isWorktreeName, nextFreeName, toFolderName } from './worktreeName'

describe('toFolderName', () => {
  it.each([
    ['provider and specialties', 'provider-and-specialties'],
    ['  dev  ', 'dev'],
    ['feature/providers-and-specialties', 'feature-providers-and-specialties'],
    ['Fix: CSV import!', 'Fix-CSV-import'],
    ['--leading', 'leading'],
    ['.hidden', 'hidden'],
    ['trailing...', 'trailing'],
    ['a   b//c', 'a-b-c'],
    ['v1.2_rc', 'v1.2_rc'],
    ['!!!', ''],
    ['', '']
  ])('%j -> %j', (input, out) => {
    expect(toFolderName(input)).toBe(out)
    if (out) expect(isWorktreeName(out)).toBe(true)
  })
  it('caps the length', () => {
    expect(toFolderName('a'.repeat(300))).toHaveLength(100)
  })
})

describe('nextFreeName', () => {
  it('keeps a free name and counts up past taken ones', () => {
    expect(nextFreeName('dev', () => false)).toBe('dev')
    const taken = new Set(['dev', 'dev-2'])
    expect(nextFreeName('dev', (c) => taken.has(c))).toBe('dev-3')
  })
  it('gives up after the limit', () => {
    expect(nextFreeName('dev', () => true, 5)).toBeNull()
  })
})

describe('isWorktreeName', () => {
  it('matches the git.ts rule', () => {
    expect(isWorktreeName('dev')).toBe(true)
    expect(isWorktreeName('provider and specialties')).toBe(false)
    expect(isWorktreeName('-x')).toBe(false)
    expect(isWorktreeName('a/b')).toBe(false)
  })
})
