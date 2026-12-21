import { execFile } from 'node:child_process'
import { isSoundName, soundPath } from '../../shared/notifications'
import { limited } from '../proc/limiter'

/** Plays a macOS system alert sound with `afplay`. The name is re-checked against the fixed list here, so only a system sound file can ever be played. Never throws. */
export function playSound(name: unknown): Promise<void> {
  if (!isSoundName(name)) return Promise.resolve()
  return limited(
    () => new Promise<void>((res, rej) => execFile('/usr/bin/afplay', [soundPath(name)], { timeout: 10_000 }, (err) => (err ? rej(err) : res())))
  ).catch((e: unknown) => {
    console.warn('[sound] could not play a notification sound:', (e as Error)?.message ?? e)
  })
}
