import { execFile } from 'node:child_process'
import { parseContextReport } from '../../shared/contextReport'
import type { ContextReport } from '../../shared/contextReport'
import type { LatestReply, SessionMeta, SessionUsage } from '../../shared/types'
import { ctx } from '../app/state'
import { configDirFor, sessionsDirFor } from '../claude/accounts'
import { isSessionId, latestReply, latestUsage, listSessions } from '../claude/sessions'
import { limited } from '../proc/limiter'
import { resolveTool, userShell } from '../tools/resolve'
import { knownWorktree } from './guards'
import { handle } from './handle'

export function registerClaude(): void {
  // Read-only listing of Claude's own session files for this exact worktree (never writes under ~/.claude).
  handle('claude:sessions', async (projectId: string, path: string): Promise<SessionMeta[]> => {
    const { p, wt } = await knownWorktree(projectId, path)
    return listSessions(wt.path, { baseDir: sessionsDirFor(ctx.store.get().settings, p) })
  })

  // Read-only: the newest Claude reply of this worktree, for the markdown "Reply" tab. Never writes; never logs text.
  handle('claude:latestReply', async (projectId: string, path: string): Promise<LatestReply | null> => {
    const { p, wt } = await knownWorktree(projectId, path)
    return latestReply(wt.path, sessionsDirFor(ctx.store.get().settings, p))
  })

  // The real `/context` breakdown of one session: runs the user's own `claude -p /context --resume <id> --no-session-persistence`
  // (read-only, nothing is saved, no model call), only when the user asks, and only for a session of this worktree. The text is
  // parsed in shared/contextReport.ts and never logged. Runs through the login shell like the tool checks, under the spawn cap.
  handle('claude:context', async (projectId: string, path: string, sessionId: string): Promise<ContextReport> => {
    const { p, wt } = await knownWorktree(projectId, path)
    if (!isSessionId(sessionId)) throw new Error('Not a session id')
    const known = await listSessions(wt.path, { baseDir: sessionsDirFor(ctx.store.get().settings, p) })
    if (!known.some((s) => s.id === sessionId)) throw new Error('That session does not belong to this worktree')
    const bin = await resolveTool('claude')
    if (!bin) throw new Error('Claude Code (claude) was not found: check Settings > tools')
    const configDir = configDirFor(ctx.store.get().settings, p)
    const env = { ...process.env, CLAUDE_CONFIG_DIR: configDir } // undefined is dropped by spawn: the default login, never an inherited one
    const out = await limited(
      () =>
        new Promise<string>((res, rej) =>
          execFile(userShell(), ['-l', '-i', '-c', 'exec "$@"', 'sh', bin, '-p', '/context', '--resume', sessionId, '--no-session-persistence'], { cwd: wt.path, env, timeout: 60_000, maxBuffer: 4 * 1024 * 1024 }, (err, stdout) =>
            err && !stdout ? rej(new Error('Claude could not report the context (is it signed in?)')) : res(stdout)
          )
        )
    )
    const report = parseContextReport(out)
    if (!report) throw new Error('Could not read the context report from Claude')
    return report
  })

  // Read-only: token use of the newest reply of the newest session (context size chip). Numbers only; never logs text.
  handle('claude:usage', async (projectId: string, path: string): Promise<SessionUsage | null> => {
    const { p, wt } = await knownWorktree(projectId, path)
    return latestUsage(wt.path, sessionsDirFor(ctx.store.get().settings, p))
  })
}
