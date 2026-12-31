import { describe, expect, it } from 'vitest'
import { pollDue } from './poll'

describe('pollDue', () => {
  it('reads every tick while focused, allowing for jitter', () => {
    expect(pollDue(true, 12000, 0, 12000)).toBe(true)
    expect(pollDue(true, 11700, 0, 12000)).toBe(true)
    expect(pollDue(true, 6000, 0, 12000)).toBe(false)
  })
  it('reads once a minute while another app has focus', () => {
    expect(pollDue(false, 48000, 0, 12000)).toBe(false)
    expect(pollDue(false, 60000, 0, 12000)).toBe(true)
  })
  it('never reads more often when away than the setting asks', () => {
    expect(pollDue(false, 60000, 0, 120000)).toBe(false)
  })
})
