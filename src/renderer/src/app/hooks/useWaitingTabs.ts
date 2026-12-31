import { useEffect, useRef, useState } from 'react'
import { replaceTerm } from '../../lib/panes'
import { openTabs } from '../openTabs'
import type { Term } from '../types'
import type { M3 } from './useTerminals'

/** Starts a reopened tab's session the first time it is on screen. A failed start stays in its tab, with Retry. */
export function useWaitingTabs(m: M3) {
  const { config, terms, layout, termsRef, configRef, setTerms, showError, updateAllScreens } = m
  const [startErrors, setStartErrors] = useState<Record<string, string>>({})
  const starting = useRef(new Set<string>())

  const start = async (t: Term) => {
    if (starting.current.has(t.id)) return
    starting.current.add(t.id)
    setStartErrors(({ [t.id]: _, ...rest }) => rest)
    try {
      const worktrees = { [t.projectId]: await window.api.listWorktrees(t.projectId) }
      const { created, failures } = await openTabs([{ ...t.waiting!, title: t.title }], configRef.current!, worktrees)
      const real = created[0]
      if (!real) return setStartErrors((e) => ({ ...e, [t.id]: failures[0] ?? 'it could not be started' }))
      const current = termsRef.current.find((x) => x.id === t.id)
      // Closed while it was starting: end what was just started.
      if (!current) return void (real.kind === 'chat' ? window.api.chat.close(real.id).catch(showError) : window.api.pty.kill(real.id))
      termsRef.current = termsRef.current.map((x) => (x.id === t.id ? { ...real, title: current.title } : x))
      setTerms(termsRef.current)
      updateAllScreens((l) => replaceTerm(l, t.id, real.id))
    } catch (e) {
      setStartErrors((errs) => ({ ...errs, [t.id]: e instanceof Error ? e.message : String(e) }))
    } finally {
      starting.current.delete(t.id)
    }
  }

  useEffect(() => {
    if (!config) return
    for (const pane of Object.values(layout.panes)) {
      const t = termsRef.current.find((x) => x.id === pane.active)
      if (t?.waiting && !startErrors[t.id]) void start(t)
    }
  }, [terms, layout]) // eslint-disable-line react-hooks/exhaustive-deps

  return { startErrors, startWaiting: start }
}
