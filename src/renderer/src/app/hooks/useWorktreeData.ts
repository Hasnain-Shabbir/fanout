import type { Project } from '@shared/types'
import { useCallback, useEffect, useRef } from 'react'
import { isProjectVisible } from '../../lib/tree'
import { errMsg, keyOf } from '../helpers'
import type { M1 } from './useAppState'
import { pollDue } from '../../lib/poll'

export function useWorktreeData(m: M1) {
  const { screenRef, config, setConfig, setWorktrees, setGitStatus, setServers, setSnap, setToast, setTools, setToolsDismissed, setExits, setSessions, setSessionErr, termsRef, configRef, snapRef, sessionsOpenRef, showError, sel } = m


  const refreshGit = useCallback(async (projectId: string) => {
    try {
      const st = await window.api.gitStatuses(projectId)
      setGitStatus((g) => ({ ...g, [projectId]: st }))
    } catch {
      /* transient (repo busy / removed); next poll retries. Not worth a toast every 12s. */
    }
    // Dev servers ride on the same schedule (expanded projects, visible window, >= 5s). Only update state on a real change.
    try {
      const sv = await window.api.serversList(projectId)
      setServers((s) => (JSON.stringify(s[projectId] ?? {}) === JSON.stringify(sv) ? s : { ...s, [projectId]: sv }))
    } catch {
      /* lsof missing or busy: simply no badges */
    }
  }, [])

  const refreshProject = useCallback(
    async (p: Project) => {
      try {
        const wts = await window.api.listWorktrees(p.id)
        setWorktrees((w) => ({ ...w, [p.id]: wts }))
        const c = configRef.current
        if (!c || isProjectVisible(p, c.ui.collapsed)) void refreshGit(p.id)
      } catch (e) {
        // Keep the last good list: a transient failure (e.g. spawn EAGAIN) must not blank the sidebar.
        setWorktrees((w) => (w[p.id] ? w : { ...w, [p.id]: [] }))
        showError(`${p.name}: ${errMsg(e)}`)
      }
    },
    [showError, refreshGit]
  )

  useEffect(() => {
    void window.api.getConfig().then(({ config: c, warning }) => {
      configRef.current = c
      screenRef.current = c.ui.activeSpace ?? ''
      setConfig(c)
      if (warning) setToast(warning)
      c.projects.forEach((p) => void refreshProject(p))
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // First-run check (also from Settings): are git, claude and the editor command found via the login shell? No network.
  const recheckTools = useCallback(async () => {
    try {
      const t = await window.api.checkTools()
      setTools(t)
      setToolsDismissed({})
      return t
    } catch {
      return null
    }
  }, [])
  useEffect(() => void recheckTools(), [recheckTools])

  // Session history for one worktree (read-only listing done in main). Only called for worktrees whose History panel is open.
  const refreshSessions = useCallback(async (projectId: string, path: string) => {
    const k = keyOf({ projectId, path })
    try {
      const list = await window.api.listSessions(projectId, path)
      setSessions((m) => ({ ...m, [k]: list }))
      setSessionErr(({ [k]: _drop, ...rest }) => rest)
    } catch (e) {
      setSessionErr((m) => ({ ...m, [k]: errMsg(e) }))
    }
  }, [])

  const refreshOpenSessions = useCallback(() => {
    for (const k of Object.keys(sessionsOpenRef.current)) {
      if (!sessionsOpenRef.current[k]) continue
      const i = k.indexOf('::') // project ids are uuids; the path may contain anything
      void refreshSessions(k.slice(0, i), k.slice(i + 2))
    }
  }, [refreshSessions])

  // Refresh worktree lists + git status (+ open session lists) when the window regains focus (picks up changes made elsewhere).
  useEffect(
    () =>
      window.api.onFocus(() => {
        configRef.current?.projects.forEach((p) => void refreshProject(p))
        refreshOpenSessions()
      }),
    [refreshProject, refreshOpenSessions]
  )

  // The opt-in daily update check found a newer release (main sends only the version number).
  useEffect(() => window.api.onUpdateAvailable((v) => setToast(`Fanout ${v} is available. Settings > Updates has the link.`)), [setToast])

  // Remember which ptys have exited so their tab can show "Session ended".
  useEffect(() => window.api.pty.onExit((id, code) => setExits((e) => ({ ...e, [id]: code }))), [])

  // Cheap git polling: only expanded projects, only while the window is visible, every gitPollMs (>= 5s), or once a
  // minute while another app has focus (focusing the window reads again at once, above).
  const pollMs = Math.max(5000, config?.settings.gitPollMs ?? 12000)
  useEffect(() => {
    if (!config) return
    let last = Date.now()
    const id = setInterval(() => {
      if (document.visibilityState !== 'visible' || !pollDue(document.hasFocus(), Date.now(), last, pollMs)) return
      last = Date.now()
      const c = configRef.current
      c?.projects.filter((p) => isProjectVisible(p, c.ui.collapsed)).forEach((p) => void refreshGit(p.id))
    }, pollMs)
    return () => clearInterval(id)
  }, [!!config, pollMs, refreshGit]) // eslint-disable-line react-hooks/exhaustive-deps

  // Status pushes from main. A terminal leaving "working" means files probably changed: refresh that project's git status (debounced).
  const gitTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({})
  useEffect(
    () =>
      window.api.onStatus((next) => {
        const prev = snapRef.current.pty
        const settled = new Set<string>()
        for (const [id, st] of Object.entries(next.pty)) {
          if (prev[id] === 'working' && st !== 'working') {
            const t = termsRef.current.find((x) => x.id === id)
            if (t) {
              settled.add(t.projectId)
              const k = `${t.projectId}::${t.worktreePath}`
              if (sessionsOpenRef.current[k]) {
                clearTimeout(gitTimers.current[`s:${k}`])
                gitTimers.current[`s:${k}`] = setTimeout(() => void refreshSessions(t.projectId, t.worktreePath), 1500)
              }
            }
          }
        }
        for (const pid of settled) {
          clearTimeout(gitTimers.current[pid])
          gitTimers.current[pid] = setTimeout(() => void refreshGit(pid), 1500)
        }
        setSnap(next)
      }),
    [refreshGit, refreshSessions]
  )

  // Tell main which worktree is in view so it doesn't notify about what you're already looking at.
  useEffect(() => {
    void window.api.setActive(sel?.projectId ?? null, sel?.path ?? null).catch(() => undefined)
  }, [sel?.projectId, sel?.path]) // eslint-disable-line react-hooks/exhaustive-deps

  return { refreshGit, refreshProject, recheckTools, refreshSessions, refreshOpenSessions, pollMs, gitTimers }
}

export type M2 = M1 & ReturnType<typeof useWorktreeData>
