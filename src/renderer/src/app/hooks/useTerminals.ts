import type { DiffMode, Group, Project, SessionLaunch, Worktree } from '@shared/types'
import { useCallback, useEffect, useRef, useState } from 'react'
import { activateTerm, addTab, collapseEmpty, leaves, paneOfTerm, removeTerm, replaceTerm, splitPane } from '../../lib/panes'
import { modelLabel } from '@shared/models'
import { accountName } from '@shared/spaces'
import { closeWarning } from '../../lib/closeWarning'
import { keyOf, shortTitle } from '../helpers'
import type { FilesReveal } from '../../features/files/FilesView'
import type { DiffRequest } from '../../features/diff/ChangesView'
import type { Term } from '../types'
import type { M2 } from './useWorktreeData'

export function useTerminals(m: M2) {
  const { showScreenOf, updateScreenOf, updateAllScreens, config, worktrees, servers, setSideView, setTerms, setToast, sessionsOpen, setSessionsOpen, termsRef, layoutRef, configRef, worktreesRef, snapRef, showError, updateLayout, refreshSessions } = m

  /**
   * Shows (or starts) a terminal for the worktree and makes it current. It opens as a tab in `paneId` (default: the
   * focused pane). Resolves to that terminal's id (undefined if it failed to start).
   */
  const openTerminal = useCallback(
    async (p: Project, wt: Worktree, kind: 'claude' | 'shell', forceNew = false, launch?: SessionLaunch, label?: string, paneId?: string, group?: { id: string; title: string }, model?: string): Promise<string | undefined> => {
      const existing = termsRef.current.filter((t) => t.projectId === p.id && t.worktreePath === wt.path)
      showScreenOf(p.id)
      const show = (id: string) => updateLayout((l) => (paneOfTerm(l, id) ? activateTerm(l, id) : addTab(l, id, paneId)))
      // Resuming a session that already has a tab: show that tab instead of starting a second copy.
      const sameSession = launch?.mode === 'resume' ? existing.find((t) => t.launch?.mode === 'resume' && t.launch.id === launch.id) : undefined
      if (sameSession) {
        show(sameSession.id)
        return sameSession.id
      }
      const reuse = !forceNew && existing.find((t) => t.kind === kind)
      if (reuse) {
        show(reuse.id)
        return reuse.id
      }
      try {
        const newSessionId = kind === 'claude' && (!launch || launch.mode === 'new') ? crypto.randomUUID() : undefined
        const id = await window.api.pty.create({ projectId: p.id, worktreePath: wt.path, kind, cols: 100, rows: 30, session: launch, groupId: group?.id, newSessionId, model })
        const n = existing.filter((t) => t.kind === kind && (!t.launch || t.launch.mode === 'new')).length
        const title =
          launch?.mode === 'resume' ? `resume: ${shortTitle(label ?? launch.id.slice(0, 8))}` : launch?.mode === 'continue' ? 'continue' : kind === 'claude' ? (n ? `claude ${n + 1}` : 'claude') : n ? `shell ${n + 1}` : 'shell'
        const term: Term = { id, projectId: p.id, worktreePath: wt.path, kind, title: group?.title ?? (model ? `${title} · ${modelLabel(model)}` : title), launch, groupId: group?.id, sessionId: launch?.mode === 'resume' ? launch.id : newSessionId, model, account: accountName(configRef.current?.spaces ?? [], p) }
        termsRef.current = [...termsRef.current, term]
        setTerms(termsRef.current)
        updateScreenOf(p.id, (l) => addTab(l, id, paneId))
        if (kind === 'claude') setTimeout(() => void refreshSessions(p.id, wt.path), 3000) // a new session file appears shortly after start
        return id
      } catch (e) {
        showError(e)
        return undefined
      }
    },
    [showError, refreshSessions, updateLayout]
  )

  /** New shell tab that runs the project's post-create command (read from config in main) in a worktree just created here. Output stays visible. */
  const openPostCreate = useCallback(
    async (p: Project, wt: Worktree) => {
      try {
        const id = await window.api.pty.create({ projectId: p.id, worktreePath: wt.path, kind: 'shell', cols: 100, rows: 30, postCreate: true })
        termsRef.current = [...termsRef.current, { id, projectId: p.id, worktreePath: wt.path, kind: 'shell', title: 'setup', account: accountName(configRef.current?.spaces ?? [], p) }]
        setTerms(termsRef.current)
        updateScreenOf(p.id, (l) => addTab(l, id))
      } catch (e) {
        showError(e)
      }
    },
    [showError, updateLayout]
  )

  const accountOf = (projectId: string) => {
    const c = configRef.current
    const p = c?.projects.find((q) => q.id === projectId)
    return c && p ? accountName(c.spaces, p) : undefined
  }

  /** Replace an ended Claude terminal with a fresh pty in the same tab slot. */
  const respawn = async (t: Term, launch: SessionLaunch | undefined) => {
    try {
      const newSessionId = !launch || launch.mode === 'new' ? crypto.randomUUID() : undefined
      const id = await window.api.pty.create({ projectId: t.projectId, worktreePath: t.worktreePath, kind: 'claude', cols: 100, rows: 30, session: launch, groupId: t.groupId, newSessionId, model: t.model })
      window.api.pty.kill(t.id) // already dead; makes main forget its status entry
      const title = launch?.mode === 'continue' ? 'continue' : t.title
      const sessionId = launch?.mode === 'resume' ? launch.id : newSessionId
      setTerms((ts) => ts.map((x) => (x.id === t.id ? { ...x, id, launch, title, sessionId, account: accountOf(t.projectId) } : x)))
      updateAllScreens((l) => replaceTerm(l, t.id, id))
      setTimeout(() => void refreshSessions(t.projectId, t.worktreePath), 3000)
    } catch (e) {
      showError(e)
    }
  }

  const toggleSessions = (p: Project, wt: Worktree) => {
    const k = keyOf({ projectId: p.id, path: wt.path })
    const open = !sessionsOpen[k]
    setSessionsOpen((m) => ({ ...m, [k]: open }))
    if (open) void refreshSessions(p.id, wt.path)
  }

  /** A new chat tab (Agent SDK, project's account). Claude only starts working on the first message. */
  const openChat = useCallback(
    async (p: Project, wt: Worktree, paneId?: string) => {
      showScreenOf(p.id)
      try {
        const id = await window.api.chat.start(p.id, wt.path)
        const n = termsRef.current.filter((t) => t.kind === 'chat' && t.projectId === p.id && t.worktreePath === wt.path).length
        termsRef.current = [...termsRef.current, { id, projectId: p.id, worktreePath: wt.path, kind: 'chat', title: n ? `chat ${n + 1}` : 'chat', account: accountName(configRef.current?.spaces ?? [], p) }]
        setTerms(termsRef.current)
        updateScreenOf(p.id, (l) => addTab(l, id, paneId))
      } catch (e) {
        showError(e)
      }
    },
    [showError, updateLayout]
  )

  /** A past session as a chat tab, or the tab that already has it: two processes must not write one session. */
  const resumeChat = async (p: Project, wt: Worktree, sessionId: string, title: string, paneId?: string) => {
    const open = () => termsRef.current.find((t) => t.kind === 'chat' && t.sessionId === sessionId)
    const show = (id: string) => updateLayout((l) => (paneOfTerm(l, id) ? activateTerm(l, id) : addTab(l, id, paneId)))
    showScreenOf(p.id)
    const already = open()
    if (already) return show(already.id)
    try {
      const { id, items } = await window.api.chat.resume(p.id, wt.path, sessionId)
      const raced = open()
      if (raced) {
        void window.api.chat.close(id).catch(showError)
        return show(raced.id)
      }
      termsRef.current = [...termsRef.current, { id, projectId: p.id, worktreePath: wt.path, kind: 'chat', title, account: accountName(configRef.current?.spaces ?? [], p), sessionId, past: items }]
      setTerms(termsRef.current)
      updateScreenOf(p.id, (l) => addTab(l, id, paneId))
    } catch (e) {
      showError(e)
    }
  }

  const setChatSession = (id: string, sessionId: string | undefined) => {
    if (termsRef.current.find((t) => t.id === id)?.sessionId === sessionId) return
    termsRef.current = termsRef.current.map((t) => (t.id === id ? { ...t, sessionId } : t))
    setTerms(termsRef.current)
  }

  /** Carry a chat's conversation on in a terminal, in the same pane. */
  const chatToTerminal = async (t: Term, sessionId: string) => {
    const c = target(t.projectId, t.worktreePath)
    if (!c) return
    const paneId = paneOfTerm(layoutRef.current, t.id) ?? undefined
    if (await openTerminal(c.p, c.wt, 'claude', true, { mode: 'resume', id: sessionId }, t.title, paneId)) closeTerm(t.id)
  }

  // Clicking a notification focuses that worktree.
  useEffect(
    () =>
      window.api.onNotifyFocus((projectId, path) => {
        const p = configRef.current?.projects.find((x) => x.id === projectId)
        const wt = worktreesRef.current[projectId]?.find((w) => w.path === path)
        if (!p || !wt) return
        const here = termsRef.current.filter((t) => t.projectId === projectId && t.worktreePath === path)
        const chat = here.find((t) => t.kind === 'chat')
        if (!chat || here.some((t) => t.kind === 'claude')) return void openTerminal(p, wt, 'claude')
        showScreenOf(projectId)
        updateLayout((l) => (paneOfTerm(l, chat.id) ? activateTerm(l, chat.id) : addTab(l, chat.id)))
      }),
    [openTerminal]
  )

  /** Open (or show) the diff tab of a worktree, in `paneId` or the focused pane. One diff tab per worktree. */
  const openDiff = (p: Project, wt: Worktree, paneId?: string) => {
    showScreenOf(p.id)
    const existing = termsRef.current.find((t) => t.kind === 'diff' && t.projectId === p.id && t.worktreePath === wt.path)
    if (existing) return updateLayout((l) => (paneOfTerm(l, existing.id) ? activateTerm(l, existing.id) : addTab(l, existing.id, paneId)))
    const id = `diff-${crypto.randomUUID()}`
    termsRef.current = [...termsRef.current, { id, projectId: p.id, worktreePath: wt.path, kind: 'diff', title: 'changes' }]
    setTerms(termsRef.current)
    updateLayout((l) => addTab(l, id, paneId))
  }

  /** Open (or show) the read-only "latest reply" tab of a worktree. One per worktree; it re-reads when shown. */
  const openReply = (p: Project, wt: Worktree, paneId?: string) => {
    showScreenOf(p.id)
    const existing = termsRef.current.find((t) => t.kind === 'reply' && t.projectId === p.id && t.worktreePath === wt.path)
    if (existing) return updateLayout((l) => (paneOfTerm(l, existing.id) ? activateTerm(l, existing.id) : addTab(l, existing.id, paneId)))
    const id = `reply-${crypto.randomUUID()}`
    termsRef.current = [...termsRef.current, { id, projectId: p.id, worktreePath: wt.path, kind: 'reply', title: 'reply' }]
    setTerms(termsRef.current)
    updateLayout((l) => addTab(l, id, paneId))
  }

  /** Open (or show) the read-only file tree tab of a worktree. One per worktree; it re-reads when shown. */
  const openFiles = (p: Project, wt: Worktree, paneId?: string) => {
    showScreenOf(p.id)
    const existing = termsRef.current.find((t) => t.kind === 'files' && t.projectId === p.id && t.worktreePath === wt.path)
    if (existing) return updateLayout((l) => (paneOfTerm(l, existing.id) ? activateTerm(l, existing.id) : addTab(l, existing.id, paneId)))
    const id = `files-${crypto.randomUUID()}`
    termsRef.current = [...termsRef.current, { id, projectId: p.id, worktreePath: wt.path, kind: 'files', title: 'files' }]
    setTerms(termsRef.current)
    updateLayout((l) => addTab(l, id, paneId))
  }

  // "Show in tree" (from the diff tab): open the worktree's Files tab beside it and ask it to reveal the file.
  const [filesReveal, setFilesReveal] = useState<Record<string, FilesReveal>>({})
  const revealInTree = (fromTermId: string, projectId: string, worktreePath: string, path: string) => {
    const p = config?.projects.find((x) => x.id === projectId)
    const wt = worktrees[projectId]?.find((w) => w.path === worktreePath)
    if (!p || !wt) return
    setSideView('explorer')
    openFiles(p, wt, paneOfTerm(layoutRef.current, fromTermId) ?? undefined)
    const t = termsRef.current.find((x) => x.kind === 'files' && x.projectId === projectId && x.worktreePath === worktreePath)
    if (t) setFilesReveal((m) => ({ ...m, [t.id]: { path, n: (m[t.id]?.n ?? 0) + 1 } }))
  }

  /** The pane to show something in without covering `from`: the one already showing it, else another, else a new split. */
  const paneBeside = (from: string, existing: Term | undefined): string | undefined => {
    const current = existing ? paneOfTerm(layoutRef.current, existing.id) : undefined
    let paneId = current && current !== from ? current : leaves(layoutRef.current.tree).find((id) => id !== from)
    if (!paneId) {
      const r = splitPane(layoutRef.current, from, 'row')
      if (r) updateLayout(() => r.layout)
      paneId = r?.paneId
    }
    if (existing && current === from && paneId) updateLayout((l) => addTab(removeTerm(l, existing.id), existing.id, paneId))
    return paneId
  }
  const viewTab = (kind: 'files' | 'diff', projectId: string, worktreePath: string) => termsRef.current.find((x) => x.kind === kind && x.projectId === projectId && x.worktreePath === worktreePath)
  const target = (projectId: string, worktreePath: string) => {
    const p = configRef.current?.projects.find((x) => x.id === projectId)
    const wt = worktreesRef.current[projectId]?.find((w) => w.path === worktreePath)
    return p && wt ? { p, wt } : null
  }

  /**
   * Open a worktree-relative file in that worktree's Files tab, at `line`. `besideOf`: keep that terminal visible
   * (see `paneBeside`). Otherwise `paneId` / focused pane.
   */
  const openFileAt = (projectId: string, worktreePath: string, path: string, line?: number, opts: { paneId?: string; besideOf?: string } = {}) => {
    const c = target(projectId, worktreePath)
    if (!c) return
    const from = opts.besideOf ? paneOfTerm(layoutRef.current, opts.besideOf) : undefined
    openFiles(c.p, c.wt, from ? paneBeside(from, viewTab('files', projectId, worktreePath)) : opts.paneId)
    const t = viewTab('files', projectId, worktreePath)
    if (t) setFilesReveal((m) => ({ ...m, [t.id]: { path, n: (m[t.id]?.n ?? 0) + 1, open: true, line } }))
  }

  /** Show one changed file in that worktree's diff tab, beside `besideOf` when given. */
  const [diffRequest, setDiffRequest] = useState<Record<string, DiffRequest>>({})
  const openDiffAt = (projectId: string, worktreePath: string, path: string, mode: DiffMode, besideOf?: string) => {
    const c = target(projectId, worktreePath)
    if (!c) return
    const from = besideOf ? paneOfTerm(layoutRef.current, besideOf) : undefined
    openDiff(c.p, c.wt, from ? paneBeside(from, viewTab('diff', projectId, worktreePath)) : undefined)
    const t = viewTab('diff', projectId, worktreePath)
    if (t) setDiffRequest((m) => ({ ...m, [t.id]: { path, mode, n: (m[t.id]?.n ?? 0) + 1 } }))
  }

  /** Open (or show) the editable files of a group's own folder. One tab per group; anchored on the first member's worktree. */
  const openGroupFiles = (g: Group, paneId?: string) => {
    const existing = termsRef.current.find((t) => t.kind === 'gfiles' && t.groupId === g.id)
    if (g.members[0]) showScreenOf(g.members[0].projectId)
    if (existing) return updateLayout((l) => (paneOfTerm(l, existing.id) ? activateTerm(l, existing.id) : addTab(l, existing.id, paneId)))
    const m = g.members[0]
    if (!m) return setToast('This group has no worktrees yet.')
    const id = `gfiles-${crypto.randomUUID()}`
    termsRef.current = [...termsRef.current, { id, projectId: m.projectId, worktreePath: m.worktreePath, kind: 'gfiles', title: `${g.name} files`, groupId: g.id }]
    setTerms(termsRef.current)
    updateLayout((l) => addTab(l, id, paneId))
  }

  const dirtyGfiles = useRef(new Set<string>())
  const closeTerm = (id: string) => {
    if (dirtyGfiles.current.has(id) && !window.confirm('This tab has unsaved edits. Close it and lose them?')) return
    dirtyGfiles.current.delete(id)
    const t = termsRef.current.find((t) => t.id === id)
    const k = t?.waiting ? undefined : t?.kind
    if (k === 'chat') void window.api.chat.close(id).catch(showError)
    else if (k === 'claude' || k === 'shell') window.api.pty.kill(id)
    termsRef.current = termsRef.current.filter((t) => t.id !== id)
    setTerms(termsRef.current)
    updateAllScreens((l) => collapseEmpty(removeTerm(l, id)))
  }

  /** A close the user asked for: one confirm if Claude is busy or servers run in that worktree (they may die with the tab). */
  const requestCloseTerm = (id: string) => {
    const t = termsRef.current.find((x) => x.id === id)
    const warning = t && !t.waiting && closeWarning(t, snapRef.current.pty[id], servers[t.projectId]?.[t.worktreePath] ?? [])
    if (warning && !window.confirm(warning)) return
    closeTerm(id)
  }

  return { openTerminal, openChat, resumeChat, setChatSession, chatToTerminal, openPostCreate, respawn, toggleSessions, openDiff, openReply, openFiles, filesReveal, setFilesReveal, revealInTree, openFileAt, openDiffAt, diffRequest, openGroupFiles, dirtyGfiles, closeTerm, requestCloseTerm }
}

export type M3 = M2 & ReturnType<typeof useTerminals>
