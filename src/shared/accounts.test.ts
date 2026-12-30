import { describe, expect, it } from 'vitest'
import { accountFor, expandHome, validateAccounts } from './accounts'

const personal = { name: 'Personal', configDir: '~/.claude-personal' }

describe('validateAccounts', () => {
  it('trims names and trailing slashes', () => {
    expect(validateAccounts([{ name: ' Personal ', configDir: '~/.claude-personal/' }])).toEqual({ ok: true, value: [personal] })
  })
  it.each([
    [[{ name: '', configDir: '/a' }]],
    [[{ name: 'x', configDir: 'relative' }]],
    [[{ name: 'x', configDir: '~/' }]],
    [[{ name: 'x', configDir: '/' }]],
    [[{ name: 'x', configDir: '/a\nb' }]],
    [[personal, personal]],
    ['nope']
  ])('rejects %j', (v) => {
    expect(validateAccounts(v).ok).toBe(false)
  })
})

describe('accountFor', () => {
  it('uses the default login when the project names no account', () => {
    expect(accountFor([personal], undefined)).toBeUndefined()
  })
  it('finds the named account', () => {
    expect(accountFor([personal], 'Personal')).toBe(personal)
  })
  it('never falls back to another account when the named one is gone', () => {
    expect(() => accountFor([], 'Personal')).toThrow(/no longer exists/)
  })
})

describe('expandHome', () => {
  it('expands only a leading ~/', () => {
    expect(expandHome('~/.claude-personal', '/Users/x')).toBe('/Users/x/.claude-personal')
    expect(expandHome('/srv/~/a', '/Users/x')).toBe('/srv/~/a')
  })
})
