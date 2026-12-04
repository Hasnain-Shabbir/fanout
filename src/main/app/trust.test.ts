import { describe, expect, it } from 'vitest'
import { isAllowedPermission, isAppUrl } from './trust'

const DEV = 'http://localhost:5173/'

describe('isAppUrl (dev server)', () => {
  it('accepts the dev server origin', () => {
    expect(isAppUrl('http://localhost:5173/', DEV)).toBe(true)
    expect(isAppUrl('http://localhost:5173/#/x?y=1', DEV)).toBe(true)
  })
  it('rejects look-alike hosts that a prefix check would let through', () => {
    expect(isAppUrl('http://localhost.evil.com/', DEV)).toBe(false)
    expect(isAppUrl('http://localhost:5173.evil.com/', DEV)).toBe(false)
    expect(isAppUrl('http://localhost@evil.com/', DEV)).toBe(false)
  })
  it('rejects other ports, schemes and files', () => {
    expect(isAppUrl('http://localhost:3000/', DEV)).toBe(false)
    expect(isAppUrl('https://localhost:5173/', DEV)).toBe(false)
    expect(isAppUrl('file:///renderer/index.html', DEV)).toBe(false)
  })
})

describe('isAppUrl (packaged)', () => {
  it('accepts our own index.html only', () => {
    expect(isAppUrl('file:///Applications/Fanout.app/Contents/Resources/app.asar/out/renderer/index.html')).toBe(true)
    expect(isAppUrl('file:///etc/passwd')).toBe(false)
    expect(isAppUrl('file:///tmp/evil/index.html')).toBe(false)
    expect(isAppUrl('http://localhost:5173/')).toBe(false)
  })
  it('rejects garbage without throwing', () => {
    expect(isAppUrl('')).toBe(false)
    expect(isAppUrl('not a url')).toBe(false)
    expect(isAppUrl('javascript:alert(1)')).toBe(false)
  })
})

describe('isAllowedPermission', () => {
  it('allows clipboard writes and nothing else', () => {
    expect(isAllowedPermission('clipboard-sanitized-write')).toBe(true)
    for (const p of ['media', 'geolocation', 'notifications', 'clipboard-read', 'openExternal', 'midi', 'fullscreen']) {
      expect(isAllowedPermission(p)).toBe(false)
    }
  })
})
