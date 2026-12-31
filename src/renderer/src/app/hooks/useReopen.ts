import type { Config, Worktree } from '@shared/types'
import { useEffect, useRef, useState } from 'react'
import { restoreLayout, snapshotWorkspace } from '../../lib/workspaces'
import { openTabs } from '../openTabs'
import type { M3 } from './useTerminals'

const SAVE_DELAY_MS = 500

/** Brings back last launch's tabs and splits (sessions start when first shown), then saves them whenever they change. */
export function useReopen(m: M3) {
  const { config, terms, layout, sidebarW, termsRef, configRef, setTerms, setToast, showError, allScreens, loadScreens, rearrange } = m
  const [ready, setReady] = useState(false)
  const started = useRef(false)
  const used = useRef(false) // nothing is saved over the last session before a tab was open here

  useEffect(() => {
    if (!config || started.current) return
    started.current = true
    void restore(config).catch(showError).finally(() => setReady(true))
  }, [!!config]) // eslint-disable-line react-hooks/exhaustive-deps

  const restore = async (c: Config) => {
    const last = await window.api.takeSession()
    if (!last) return
    const worktrees: Record<string, Worktree[]> = {}
    for (const p of c.projects) worktrees[p.id] = await window.api.listWorktrees(p.id).catch(() => [])
    const screens: ReturnType<typeof allScreens>['screens'] = {}
    const created: typeof terms = []
    const failures: string[] = []
    for (const [key, saved] of Object.entries(last.screens)) {
      const r = await openTabs(saved.tabs, c, worktrees, { later: true })
      created.push(...r.created)
      failures.push(...r.failures)
      screens[key] = restoreLayout(saved, r.termIdAt)
    }
    termsRef.current = [...termsRef.current, ...created]
    setTerms(termsRef.current)
    loadScreens(screens, last.screen)
    rearrange() // a project may have moved to another space since
    if (failures.length) setToast(`${failures.length} tab(s) from last time could not be reopened:\n${failures.slice(0, 4).join('\n')}`)
  }

  useEffect(() => {
    if (terms.length) used.current = true
    if (!ready || !used.current || !configRef.current?.settings.reopenOnLaunch) return
    const t = setTimeout(() => {
      const { screen, screens } = allScreens()
      const ui = { collapsed: {}, sidebarW, appTheme: configRef.current!.settings.appTheme }
      const snapshots = Object.fromEntries(Object.entries(screens).map(([k, l]) => [k, snapshotWorkspace(l, termsRef.current, ui, { chats: true })]))
      void window.api.saveSession({ screen, screens: snapshots }).catch(showError)
    }, SAVE_DELAY_MS)
    return () => clearTimeout(t)
  }, [ready, terms, layout]) // eslint-disable-line react-hooks/exhaustive-deps
}
