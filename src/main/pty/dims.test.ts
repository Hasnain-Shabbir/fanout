import { describe, expect, it } from 'vitest'
import { validDims } from './dims'

describe('validDims', () => {
  it('accepts ordinary sizes', () => {
    expect(validDims(100, 30)).toEqual({ cols: 100, rows: 30 })
    expect(validDims(2, 2)).toEqual({ cols: 2, rows: 2 })
    expect(validDims(1000, 1000)).toEqual({ cols: 1000, rows: 1000 })
  })
  it('rejects NaN, fractions, out-of-range and non-numbers', () => {
    for (const bad of [NaN, Infinity, -1, 0, 1, 1001, 1.5, '80', null, undefined, {}]) {
      expect(validDims(bad, 30)).toBeNull()
      expect(validDims(80, bad)).toBeNull()
    }
  })
})
