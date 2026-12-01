import type { SessionLaunch } from '../../shared/types'
import { isSessionId } from './sessions'

/** POSIX single-quote escaping, used for every argument typed into the user's shell. */
export function shQuote(s: string): string {
  return `'${s.replace(/'/g, `'\\''`)}'`
}

/**
 * The line typed into the login shell to start Claude (including the trailing CR).
 * `exec` replaces the shell with claude, so when claude ends the pty ends and the UI can show
 * "Session ended" (without it you would land in a live shell and the app could not tell).
 * claudeArgs come from settings; a resume id must be UUID-like and is quoted like any other arg. `groupArgs` are built in main
 * from a group's own config (folder + role pointer), never taken from the renderer, and are quoted the same way.
 */
export function buildClaudeCommand(claudeArgs: string[], launch: SessionLaunch = { mode: 'new' }, groupArgs: string[] = [], newSessionId?: string): string {
  const extra: string[] = []
  if (newSessionId !== undefined) {
    if (!isSessionId(newSessionId) || launch.mode !== 'new') throw new Error('Invalid session id')
    extra.push('--session-id', newSessionId) // a fresh conversation under an id we know, so a saved workspace can resume it
  }
  if (launch.mode === 'continue') extra.push('--continue')
  else if (launch.mode === 'resume') {
    if (!isSessionId(launch.id)) throw new Error('Invalid session id')
    extra.push('--resume', launch.id)
  }
  return ['exec', 'claude', ...[...claudeArgs, ...groupArgs, ...extra].map(shQuote)].join(' ') + '\r'
}

/**
 * Post-create command typed into the new worktree's shell (plus CR). Unlike claude args it is shell
 * code by design (`pnpm install && ...`), so it is NOT quoted; it is typed into the user's own pty
 * shell where the output is visible, never run through a shell the app owns. Single line only, so
 * what the create dialog shows is exactly what runs.
 */
export function buildPostCreateInput(cmd: string): string {
  const t = cmd.trim()
  // eslint-disable-next-line no-control-regex
  if (!t || /[\u0000-\u001f\u007f]/.test(t)) throw new Error('Invalid post-create command')
  return t + '\r'
}
