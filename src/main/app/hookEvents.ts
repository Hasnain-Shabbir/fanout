import type { HookEvent } from '../hooks/events'
import { knownWorktree, safeReal } from '../ipc/guards'
import { ctx } from './state'

// ---- Hook events -> status. Events are untrusted DATA from a file: each one is matched to a terminal this app
// created (pty id), its worktree must equal that terminal's worktree and still be a known worktree of its
// project (knownWorktree). Anything else is dropped. An event can only ever nudge a status; it runs nothing. ----
const hookKnownUntil = new Map<string, number>()
let hookChain: Promise<void> = Promise.resolve()

async function applyHookEvent(ev: HookEvent): Promise<void> {
  const meta = ctx.status.meta(ev.ptyId)
  if (!meta || meta.kind !== 'claude') return
  const same = ev.worktree === meta.worktreePath || (safeReal(ev.worktree) !== null && safeReal(ev.worktree) === safeReal(meta.worktreePath))
  if (!same) return
  if ((hookKnownUntil.get(ev.ptyId) ?? 0) < Date.now()) {
    await knownWorktree(meta.projectId, meta.worktreePath) // throws if no longer in `git worktree list`
    hookKnownUntil.set(ev.ptyId, Date.now() + 60_000)
  }
  if (ctx.status.meta(ev.ptyId)) ctx.status.hookEvent(ev.ptyId, ev.event, ev.notificationType)
}

export function onHookEvents(events: HookEvent[]): void {
  for (const ev of events) {
    // Serialized so events are applied in order even when a validation awaits git.
    hookChain = hookChain.then(() => applyHookEvent(ev)).catch(() => undefined)
  }
}
