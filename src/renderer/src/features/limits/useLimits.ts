import type { LimitState } from '@shared/limits'
import { useEffect, useState } from 'react'

/** Plan limits by account. Read when an account is shown or the window is focused; main pushes changes while sessions work. */
export function useLimits(account: string | undefined, onError: (e: unknown) => void) {
  const [state, setState] = useState<LimitState>({})
  const [dismissed, setDismissed] = useState<Record<string, number>>({})

  useEffect(() => window.api.limits.onUpdate(setState), [])
  useEffect(() => {
    if (account === undefined) return
    const load = () => void window.api.limits.get(account).then(setState).catch(onError)
    load()
    return window.api.onFocus(load)
  }, [account]) // eslint-disable-line react-hooks/exhaustive-deps

  return {
    current: account === undefined ? undefined : state[account],
    /** Blocks to show. A dismissed one returns if more sessions are stopped. */
    alerts: Object.entries(state).filter(([name, a]) => a.blocked && !a.continued && dismissed[name] !== a.stopped.length),
    carryOn: (name: string) => void window.api.limits.continue(name).catch(onError),
    dismiss: (name: string) => setDismissed((d) => ({ ...d, [name]: state[name]?.stopped.length ?? 0 }))
  }
}
