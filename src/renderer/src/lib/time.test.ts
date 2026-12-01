import { describe, expect, it } from 'vitest'
import { timeAgo } from './time'

describe('timeAgo', () => {
  const now = Date.UTC(2026, 0, 20, 12, 0, 0)
  it('formats relative times', () => {
    expect(timeAgo(now - 5_000, now)).toBe('just now')
    expect(timeAgo(now + 5_000, now)).toBe('just now') // clock skew never goes negative
    expect(timeAgo(now - 5 * 60_000, now)).toBe('5m ago')
    expect(timeAgo(now - 3 * 3600_000, now)).toBe('3h ago')
    expect(timeAgo(now - 2 * 86400_000, now)).toBe('2d ago')
    expect(timeAgo(now - 30 * 86400_000, now)).toBe('2025-12-21')
  })
})
