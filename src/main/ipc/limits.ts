import { ctx } from '../app/state'
import { handle } from './handle'

const name = (v: unknown): string => {
  if (typeof v !== 'string' || (v !== '' && !ctx.store.get().settings.claudeAccounts.some((a) => a.name === v))) throw new Error('No such account')
  return v
}

/** Takes only an account name ('' = the default login); folders and the binary are decided in main. */
export function registerLimits(): void {
  handle('limits:get', (account: string) => ctx.limits.refresh(name(account)))
  handle('limits:continue', (account: string) => ctx.limits.continue(name(account)))
}
