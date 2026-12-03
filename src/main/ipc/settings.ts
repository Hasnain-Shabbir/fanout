import { sanitizeSettings } from '../../shared/settingsValidation'
import type { Settings } from '../../shared/types'
import { updateBadge } from '../app/badge'
import { ctx } from '../app/state'
import { checkTools } from '../tools/resolve'
import { handle } from './handle'

export function registerSettings(): void {
  handle('settings:save', (patch: unknown): Settings => {
    const { value, errors } = sanitizeSettings(patch, ctx.store.get().settings)
    const msgs = Object.entries(errors).map(([k, m]) => `${k}: ${m}`)
    if (msgs.length) throw new Error(`Settings not saved.\n${msgs.join('\n')}`)
    ctx.store.update((c) => {
      c.settings = value
    })
    updateBadge() // notifyEnabled/muting may have changed
    return value
  })

  handle('tools:check', () => checkTools())
}
