/**
 * Pure helpers for ending pty children reliably (no node-pty, no Electron; timers and signals are injected).
 *
 * Why: node-pty keeps one waitpid thread per pty and joins it when the process tears down, so ONE child that
 * never dies (observed under CPU load: a shell killed right after spawn loses its SIGHUP and sits at its
 * prompt forever) makes quitting hang. SIGHUP is the polite signal; if the child is still there after a short
 * grace we send SIGKILL, and on quit we wait (bounded) for the exits before letting the process tear down.
 */

export interface KillDeps {
  /** Polite hang-up (what `IPty.kill()` sends). */
  hup: () => void
  /** SIGKILL the same child. Must not throw if it is already gone. */
  sigkill: () => void
  /** True once the child has exited (its onExit fired). */
  exited: () => boolean
  schedule: (fn: () => void, ms: number) => unknown
}

export const KILL_GRACE_MS = 1000

/** SIGHUP now; SIGKILL after `graceMs` if the child is still alive. Returns true if escalation was scheduled. */
export function killWithEscalation(d: KillDeps, graceMs = KILL_GRACE_MS): void {
  d.hup()
  d.schedule(() => {
    if (!d.exited()) d.sigkill()
  }, graceMs)
}

export interface ShutdownDeps {
  /** Number of children still alive. */
  alive: () => number
  /** Send SIGHUP (with its own escalation) to everyone. */
  killAll: () => void
  /** SIGKILL everyone still alive right now. */
  sigkillAll: () => void
  sleep: (ms: number) => Promise<void>
}

export interface ShutdownResult {
  /** 'clean': all exited after the hang-up; 'killed': needed SIGKILL; 'timeout': something still alive at the deadline. */
  outcome: 'clean' | 'killed' | 'timeout'
  remaining: number
}

/**
 * Quit path: hang up everyone, wait up to `graceMs` for them to exit, SIGKILL stragglers, wait up to `killMs`
 * more. Always resolves within roughly graceMs + killMs so the caller can then exit regardless.
 */
export async function shutdownAll(d: ShutdownDeps, { graceMs = 1200, killMs = 800, pollMs = 25 } = {}): Promise<ShutdownResult> {
  if (d.alive() === 0) return { outcome: 'clean', remaining: 0 }
  d.killAll()
  const waitFor = async (budget: number) => {
    for (let t = 0; t < budget && d.alive() > 0; t += pollMs) await d.sleep(pollMs)
  }
  await waitFor(graceMs)
  if (d.alive() === 0) return { outcome: 'clean', remaining: 0 }
  d.sigkillAll()
  await waitFor(killMs)
  const remaining = d.alive()
  return { outcome: remaining === 0 ? 'killed' : 'timeout', remaining }
}
