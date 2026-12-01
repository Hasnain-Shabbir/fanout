import { actionForEvent, type KeyLike } from '../../../shared/keybindings'

export type { KeyLike }

/** Maps a keydown to an app action (spec 4.7a), or null. `overrides` are the user's custom bindings (settings.keybindings). */
export function keyToAction(e: KeyLike, overrides?: Record<string, string>): string | null {
  return actionForEvent(e, overrides)
}
