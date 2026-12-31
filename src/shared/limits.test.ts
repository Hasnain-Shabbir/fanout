import { describe, expect, it } from 'vitest'
import { blocking, parseUsage } from './limits'

const answer = (five: number, week = 1) => ({
  rate_limits_available: true,
  rate_limits: {
    five_hour: { utilization: Math.round(five), utilization_precise: five, resets_at: '2026-12-30T20:50:00+00:00' },
    seven_day: { utilization: week, resets_at: '2027-01-06T15:00:00+00:00' },
    extra_usage: { is_enabled: true, monthly_limit: 5000, used_credits: 1391, currency: 'USD', decimal_places: 2 }
  }
})
const before = Date.parse('2026-12-30T18:00:00Z')

describe('parseUsage', () => {
  it('reads the windows and the extra spend', () => {
    expect(parseUsage(answer(4.6))).toEqual({
      session: { percent: 4.6, resetsAt: Date.parse('2026-12-30T20:50:00Z') },
      week: { percent: 1, resetsAt: Date.parse('2027-01-06T15:00:00Z') },
      extra: { used: 13.91, limit: 50, currency: 'USD' }
    })
  })
  it('is empty without plan limits or for anything unexpected', () => {
    for (const raw of [null, {}, { rate_limits_available: false, rate_limits: null }, 'x']) expect(parseUsage(raw)).toBeNull()
  })
})

describe('blocking', () => {
  it('blocks from 98% until the window resets', () => {
    expect(blocking(parseUsage(answer(97.9)), before)).toBeNull()
    expect(blocking(parseUsage(answer(98)), before)?.window).toBe('session')
    expect(blocking(parseUsage(answer(100)), Date.parse('2026-12-30T21:00:00Z'))).toBeNull()
  })
  it('names the limit that lasts longest', () => {
    expect(blocking(parseUsage(answer(100, 100)), before)?.window).toBe('week')
  })
})
