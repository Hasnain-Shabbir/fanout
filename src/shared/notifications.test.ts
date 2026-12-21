import { describe, expect, it } from 'vitest'
import { DEFAULT_NOTIFY_SOUNDS, isSoundName, soundPath, validateNotifySounds } from './notifications'
import { DEFAULT_SETTINGS } from './types'
import { sanitizeSettings } from './settingsValidation'

describe('notification sounds', () => {
  it('only accepts names from the fixed list', () => {
    expect(isSoundName('Glass')).toBe(true)
    expect(isSoundName('glass')).toBe(false)
    expect(isSoundName('../../evil')).toBe(false)
    expect(isSoundName('Glass.aiff')).toBe(false)
  })
  it('maps a name to the system sound file', () => {
    expect(soundPath('Ping')).toBe('/System/Library/Sounds/Ping.aiff')
  })
  it('validates both kinds, keeping defaults for missing keys', () => {
    expect(validateNotifySounds({ finished: 'Pop' })).toEqual({ ok: true, value: { 'needs-input': 'Glass', finished: 'Pop' } })
    expect(validateNotifySounds({ 'needs-input': 'off' })).toEqual({ ok: true, value: { 'needs-input': 'off', finished: 'off' } })
    expect(validateNotifySounds({ 'needs-input': '/tmp/x.aiff' }).ok).toBe(false)
    expect(validateNotifySounds('Glass').ok).toBe(false)
  })
  it('defaults: a sound when Claude needs you, silent when it finishes', () => {
    expect(DEFAULT_SETTINGS.notifySounds).toEqual(DEFAULT_NOTIFY_SOUNDS)
    expect(DEFAULT_NOTIFY_SOUNDS).toEqual({ 'needs-input': 'Glass', finished: 'off' })
  })
  it('goes through sanitizeSettings', () => {
    expect(sanitizeSettings({ notifySounds: { finished: 'Tink' } }).value.notifySounds.finished).toBe('Tink')
    const bad = sanitizeSettings({ notifySounds: { finished: 'nope' } })
    expect(bad.errors.notifySounds).toBeTruthy()
    expect(bad.value.notifySounds).toEqual(DEFAULT_NOTIFY_SOUNDS)
  })
})
