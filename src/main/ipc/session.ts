import type { LastSession } from '../../shared/types'
import { sanitizeLastSession } from '../../shared/workspaces'
import { ctx } from '../app/state'
import { handle } from './handle'

/**
 * The screens as they were last, so a new launch can bring them back. Handed out once per run of the app: a reloaded
 * window must not start a second process on a conversation that is still running.
 */
export function registerSession(): void {
  let taken = false
  handle('session:take', (): LastSession | null => {
    if (taken) return null
    taken = true
    const c = ctx.store.get()
    return c.settings.reopenOnLaunch ? (c.lastSession ?? null) : null
  })
  handle('session:save', (input: unknown) => {
    const known = new Set(ctx.store.get().projects.map((p) => p.id))
    const value = sanitizeLastSession(input, known)
    ctx.store.update((c) => {
      c.lastSession = value
    })
  })
}
