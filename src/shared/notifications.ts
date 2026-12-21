/**
 * Notification sounds and the test-notification result. Pure.
 *
 * Sounds: macOS built-in alert sounds only (`/System/Library/Sounds/<name>.aiff`). A setting can
 * only ever name one of these, so main never plays a path that came from config or the renderer.
 */
export const SOUND_NAMES = ['Basso', 'Blow', 'Bottle', 'Frog', 'Funk', 'Glass', 'Hero', 'Morse', 'Ping', 'Pop', 'Purr', 'Sosumi', 'Submarine', 'Tink'] as const
export type SoundName = (typeof SOUND_NAMES)[number]
export type SoundChoice = SoundName | 'off'

/** `Settings.notifySounds`: one sound per notification kind, played by the app itself (so it still plays when macOS blocks notifications). Applies live. */
export interface NotifySounds {
  'needs-input': SoundChoice
  finished: SoundChoice
}

export const DEFAULT_NOTIFY_SOUNDS: NotifySounds = { 'needs-input': 'Glass', finished: 'off' }

export const isSoundName = (v: unknown): v is SoundName => typeof v === 'string' && (SOUND_NAMES as readonly string[]).includes(v)

const isChoice = (v: unknown): v is SoundChoice => v === 'off' || isSoundName(v)

export const soundPath = (name: SoundName): string => `/System/Library/Sounds/${name}.aiff`

export function validateNotifySounds(v: unknown): { ok: true; value: NotifySounds } | { ok: false; error: string } {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return { ok: false, error: 'Sounds must be an object' }
  const r = v as Record<string, unknown>
  const value: NotifySounds = { ...DEFAULT_NOTIFY_SOUNDS }
  for (const k of ['needs-input', 'finished'] as const) {
    if (!(k in r)) continue
    if (!isChoice(r[k])) return { ok: false, error: `Unknown sound for "${k}"` }
    value[k] = r[k]
  }
  return { ok: true, value }
}

/** What macOS did with a test notification (Settings → Send test notification). `error` is macOS's reason, never terminal text. */
export type NotifyTestResult = { result: 'shown' | 'no-answer' | 'unsupported' } | { result: 'failed'; error: string }
