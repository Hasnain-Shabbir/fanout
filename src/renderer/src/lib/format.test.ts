import { describe, expect, it } from 'vitest'
import { fmtTok, fmtTokPrecise, isDeferred } from './format'

describe('token formats', () => {
  it('rounds for the status bar', () => {
    expect([604, 72900, 113380, 1250000].map(fmtTok)).toEqual(['604', '73k', '113k', '1.3M'])
  })
  it('keeps one decimal for the breakdown, like /context', () => {
    expect([604, 72900, 10000, 35300, 894100, 1000000].map(fmtTokPrecise)).toEqual(['604', '72.9k', '10k', '35.3k', '894.1k', '1m'])
  })
})

describe('isDeferred', () => {
  it('recognises the on-demand categories only', () => {
    expect(isDeferred('MCP tools (deferred)')).toBe(true)
    expect(isDeferred('System tools (deferred)')).toBe(true)
    expect(isDeferred('MCP tools')).toBe(false)
    expect(isDeferred('Messages')).toBe(false)
  })
})
