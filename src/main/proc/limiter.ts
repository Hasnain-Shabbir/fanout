/**
 * Process-spawn throttle. Every short-lived child (git, lsof, login-shell probes) goes through `limited()` so a
 * burst of polls can never exhaust the per-user process table (`spawn ... EAGAIN`). Pure Node, no Electron.
 */
export const MAX_CONCURRENT = 4

export interface Limiter {
  run<T>(fn: () => Promise<T>): Promise<T>
  readonly active: number
  readonly queued: number
}

export function createLimiter(max: number): Limiter {
  let active = 0
  const waiting: Array<() => void> = []
  const next = (): void => {
    active--
    waiting.shift()?.()
  }
  return {
    run<T>(fn: () => Promise<T>): Promise<T> {
      return new Promise<T>((resolve, reject) => {
        const start = (): void => {
          active++
          fn().then(resolve, reject).finally(next)
        }
        if (active < max) start()
        else waiting.push(start)
      })
    },
    get active() {
      return active
    },
    get queued() {
      return waiting.length
    }
  }
}

export const isTransientSpawnError = (e: unknown): boolean => {
  const code = (e as { code?: unknown } | null)?.code
  return code === 'EAGAIN' || code === 'EMFILE' || code === 'ENFILE' || code === 'ENOMEM'
}

/** Retry only resource-exhaustion errors, with a short growing delay. Anything else is rethrown at once. */
export async function retryTransient<T>(fn: () => Promise<T>, tries = 4, sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms))): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await fn()
    } catch (e) {
      if (i >= tries - 1 || !isTransientSpawnError(e)) throw e
      await sleep(150 * 2 ** i)
    }
  }
}

const shared = createLimiter(MAX_CONCURRENT)

/** Run a spawn-based task under the shared cap, retrying EAGAIN-style failures. */
export function limited<T>(fn: () => Promise<T>): Promise<T> {
  return shared.run(() => retryTransient(fn))
}
