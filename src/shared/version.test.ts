import { describe, expect, it } from 'vitest'
import { isNewer, parseVersion } from './version'

describe('parseVersion', () => {
  it('reads plain and v-prefixed versions', () => {
    expect(parseVersion('1.2.3')).toEqual([1, 2, 3])
    expect(parseVersion('v0.10.0')).toEqual([0, 10, 0])
    expect(parseVersion(' v2.0.1 ')).toEqual([2, 0, 1])
  })
  it('rejects anything else', () => {
    for (const bad of ['', '1.2', '1.2.3.4', 'v1.2.3-beta.1', '1.2.3+build', 'latest', '1.2.x', '-1.2.3', '1234567.0.0', '<script>']) {
      expect(parseVersion(bad)).toBeNull()
    }
  })
})

describe('isNewer', () => {
  it('compares numerically, not as text', () => {
    expect(isNewer('v0.10.0', '0.9.0')).toBe(true)
    expect(isNewer('1.0.0', '0.99.99')).toBe(true)
    expect(isNewer('0.1.1', '0.1.0')).toBe(true)
  })
  it('is false for equal, older or unreadable versions', () => {
    expect(isNewer('0.1.0', '0.1.0')).toBe(false)
    expect(isNewer('0.1.0', '0.2.0')).toBe(false)
    expect(isNewer('garbage', '0.1.0')).toBe(false)
    expect(isNewer('0.2.0', 'garbage')).toBe(false)
  })
})
