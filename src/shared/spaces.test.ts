import { describe, expect, it } from 'vitest'
import { MAX_SPACES, accountName, inView, sanitizeSpaces, validateSpace } from './spaces'

const png = 'data:image/png;base64,iVBORw0KGgo='

describe('validateSpace', () => {
  it('trims the name and keeps picture and account', () => {
    expect(validateSpace({ name: ' Work ', color: 2, picture: png, account: 'Company' })).toEqual({ ok: true, value: { name: 'Work', color: 2, picture: png, account: 'Company' } })
  })
  it('falls back to the first colour', () => {
    expect(validateSpace({ name: 'a', color: 99 })).toEqual({ ok: true, value: { name: 'a', color: 0 } })
  })
  it('rejects a missing name and a picture that is not a PNG data URL', () => {
    expect(validateSpace({ name: '  ' }).ok).toBe(false)
    expect(validateSpace({ name: 'a', picture: 'https://example.com/x.png' }).ok).toBe(false)
    expect(validateSpace({ name: 'a', picture: 'data:image/svg+xml;base64,AAAA' }).ok).toBe(false)
  })
})

describe('sanitizeSpaces', () => {
  it('drops junk and duplicates, keeps a space with a bad picture, and caps the list', () => {
    expect(sanitizeSpaces([null, { name: 'no id' }, { id: 'a', name: 'A', picture: 'nope' }, { id: 'a', name: 'again' }])).toEqual([{ id: 'a', name: 'A', color: 0 }])
    expect(sanitizeSpaces(Array.from({ length: 30 }, (_, i) => ({ id: `s${i}`, name: 'x' })))).toHaveLength(MAX_SPACES)
    expect(sanitizeSpaces('x')).toEqual([])
  })
})

describe('accountName', () => {
  const spaces = [{ id: 'w', name: 'Work', color: 0, account: 'Company' }, { id: 'h', name: 'Home', color: 1 }]
  it('lets the space decide, including the default login', () => {
    expect(accountName(spaces, { spaceId: 'w', account: 'Personal' })).toBe('Company')
    expect(accountName(spaces, { spaceId: 'h', account: 'Personal' })).toBeUndefined()
  })
  it('keeps the project choice outside any space', () => {
    expect(accountName(spaces, { account: 'Personal' })).toBe('Personal')
  })
})

describe('inView', () => {
  it('shows everything in All, else only that space', () => {
    const list = [{ spaceId: 'a' }, {}]
    expect(inView(list, null)).toHaveLength(2)
    expect(inView(list, 'a')).toEqual([{ spaceId: 'a' }])
  })
})
