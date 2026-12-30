import type { Project, SavedWorkspace, SessionLaunch, SessionMeta, Worktree, Settings } from '@shared/types'
import { worktreeLabel } from '../../lib/names'
import { isProjectVisible } from '../../lib/tree'
import { restoreLayout, snapshotWorkspace } from '../../lib/workspaces'
import { errMsg } from '../helpers'
import type { RenameReq, Term } from '../types'
import type { M3 } from './useTerminals'

export function useProjectActions(m: M3) {
  const { rearrange, config, setConfig, worktrees, terms, setTerms, setToast, sidebarW, setSidebarW, setRenameFor, setWorkspacesOpen, termsRef, layoutRef, configRef, worktreesRef, showError, updateLayout, activeTerm, sel, refreshGit, refreshProject, refreshSessions, closeTerm } = m

  const addProject = async () => {
    try {
      const r = await window.api.addProject()
      if (!r) return
      let p: Project
      if ('project' in r) p = r.project
      else {
        const ok = window.confirm(`"${r.needsInit}" is not a git repository.\n\nFanout can run these two commands there so you can use worktrees:\n  git init -b main\n  git commit --allow-empty -m "Initial commit"\n\nNo files are added. Initialise it?`)
        if (!ok) return
        p = await window.api.initRepo()
      }
      const { config: c } = await window.api.getConfig()
      setConfig({ ...c })
      void refreshProject(p)
    } catch (e) {
      showError(e)
    }
  }

  const removeProject = async (p: Project) => {
    const live = terms.filter((t) => t.projectId === p.id)
    const msg = `Remove "${p.name}" from the app? Files on disk are not touched.` + (live.length ? ` ${live.length} open terminal(s) will be closed.` : '')
    if (!window.confirm(msg)) return
    try {
      live.forEach((t) => closeTerm(t.id))
      await window.api.removeProject(p.id)
      const { config: c } = await window.api.getConfig()
      setConfig({ ...c })
    } catch (e) {
      showError(e)
    }
  }

  const setCollapsed = (key: string, collapsed: boolean, projectToRefresh?: Project) => {
    const c = configRef.current!
    const next = { ...c, ui: { ...c.ui, collapsed: { ...c.ui.collapsed, [key]: collapsed } } }
    configRef.current = next
    setConfig(next)
    void window.api.setCollapsed(key, collapsed)
    if (!collapsed) (projectToRefresh ? [projectToRefresh] : next.projects.filter((p) => isProjectVisible(p, next.ui.collapsed))).forEach((p) => void refreshGit(p.id))
  }

  const toggleMute = async (p: Project) => {
    try {
      await window.api.setMuted(p.id, !p.muted)
      const { config: c } = await window.api.getConfig()
      setConfig({ ...c })
    } catch (e) {
      showError(e)
    }
  }

  const saveEditorSettings = async (patch: Partial<Pick<Settings, 'editorWordWrap' | 'editorAutoSave'>>) => {
    try {
      const settings = await window.api.saveSettings(patch)
      const next = { ...configRef.current!, settings }
      configRef.current = next
      setConfig(next)
    } catch (e) {
      showError(e)
    }
  }

  const openEditor = async (p: Project, wt: Worktree) => {
    try {
      await window.api.openInEditor(p.id, wt.path)
    } catch (e) {
      showError(`Open in VS Code failed: ${errMsg(e)}`)
    }
  }

  /** One VS Code window with every worktree of the project as a folder (generated .code-workspace in the app's own folder). */
  const openProjectEditor = async (p: Project) => {
    try {
      await window.api.openProjectInEditor(p.id)
    } catch (e) {
      showError(`Open project in VS Code failed: ${errMsg(e)}`)
    }
  }

  const selProject = config?.projects.find((p) => p.id === sel?.projectId)
  const activeGroup = activeTerm?.groupId ? config?.groups.find((g) => g.id === activeTerm.groupId) : undefined
  const activeMember = activeGroup?.members.find((m) => m.projectId === activeTerm?.projectId && m.worktreePath === activeTerm?.worktreePath)
  const selWt = selProject && worktrees[selProject.id]?.find((w) => w.path === sel?.path)
  const termById = (id: string) => terms.find((t) => t.id === id)
  const wtLabel = (t: Term) => {
    const w = worktrees[t.projectId]?.find((x) => x.path === t.worktreePath)
    const p = config?.projects.find((x) => x.id === t.projectId)
    if (w && p) return worktreeLabel(p, w)
    return w?.branch ?? t.worktreePath.split('/').pop() ?? t.worktreePath
  }

  const reloadConfig = async () => {
    const { config: c } = await window.api.getConfig()
    setConfig({ ...c })
  }
  /** After a space was saved or removed, or a project moved: reload, then put tabs on their new screens. */
  const applySpaces = async () => {
    const { config: c } = await window.api.getConfig()
    configRef.current = c
    setConfig({ ...c })
    rearrange()
  }

  /** Save the current screen. Claude tabs keep their conversation id only when that session really exists (checked against Claude's own files). */
  const saveWorkspace = async (name: string) => {
    const c = configRef.current!
    const claude = termsRef.current.filter((t) => t.kind === 'claude')
    const lists = new Map<string, SessionMeta[]>()
    for (const t of claude) {
      const k = `${t.projectId}\n${t.worktreePath}`
      if (!lists.has(k)) lists.set(k, await window.api.listSessions(t.projectId, t.worktreePath).catch(() => []))
    }
    const sessionOf = new Map<string, string>()
    const claimed = new Set<string>()
    for (const t of claude) {
      const known = lists.get(`${t.projectId}\n${t.worktreePath}`) ?? []
      if (t.sessionId && known.some((s) => s.id === t.sessionId)) {
        sessionOf.set(t.id, t.sessionId)
        claimed.add(t.sessionId)
      }
    }
    for (const t of claude) {
      // "continue" tabs do not know their id: they hold the newest conversation nobody else claimed.
      if (sessionOf.has(t.id) || t.launch?.mode !== 'continue') continue
      const pick = (lists.get(`${t.projectId}\n${t.worktreePath}`) ?? []).find((s) => !claimed.has(s.id))
      if (pick) {
        sessionOf.set(t.id, pick.id)
        claimed.add(pick.id)
      }
    }
    const snap = snapshotWorkspace(layoutRef.current, termsRef.current.map((t) => ({ ...t, sessionId: sessionOf.get(t.id) })), { collapsed: c.ui.collapsed, sidebarW, appTheme: c.settings.appTheme })
    await window.api.saveWorkspace({ name, ...snap })
    await reloadConfig()
  }

  /** Replace the screen with a saved one: close what is open, start each saved tab again (Claude tabs resume), rebuild the splits. */
  const openWorkspace = async (ws: SavedWorkspace) => {
    const c = configRef.current!
    const here = Object.values(layoutRef.current.panes).flatMap((p) => p.tabs) // other spaces' screens are left alone
    const open = here.length
    if (open > 0 && !window.confirm(`Opening “${ws.name}” closes the ${open} tab(s) that are open now. Running Claude sessions end; you can resume them from History.`)) return
    for (const id of here) closeTerm(id)
    const created: Term[] = []
    const termIdAt: (string | undefined)[] = []
    const failures: string[] = []
    const existing = new Map<string, Set<string>>()
    for (const tab of ws.tabs) {
      const p = c.projects.find((x) => x.id === tab.projectId)
      const wt = worktrees[tab.projectId]?.find((w) => w.path === tab.worktreePath)
      if (!p || !wt) {
        termIdAt.push(undefined)
        failures.push(`${tab.title}: its worktree no longer exists`)
        continue
      }
      const base = { projectId: tab.projectId, worktreePath: tab.worktreePath, title: tab.title }
      try {
        if (tab.kind === 'gfiles') {
          if (!tab.groupId || !c.groups.some((g) => g.id === tab.groupId)) {
            termIdAt.push(undefined)
            failures.push(`${tab.title}: its group no longer exists`)
            continue
          }
          const id = `gfiles-${crypto.randomUUID()}`
          created.push({ id, kind: 'gfiles', ...base, groupId: tab.groupId })
          termIdAt.push(id)
        } else if (tab.kind === 'diff' || tab.kind === 'reply' || tab.kind === 'files') {
          const id = `${tab.kind}-${crypto.randomUUID()}`
          created.push({ id, kind: tab.kind, ...base })
          termIdAt.push(id)
        } else if (tab.kind === 'shell') {
          const id = await window.api.pty.create({ projectId: tab.projectId, worktreePath: tab.worktreePath, kind: 'shell', cols: 100, rows: 30 })
          created.push({ id, kind: 'shell', ...base })
          termIdAt.push(id)
        } else {
          const key = `${tab.projectId}\n${tab.worktreePath}`
          if (!existing.has(key)) existing.set(key, new Set((await window.api.listSessions(tab.projectId, tab.worktreePath).catch(() => [])).map((s) => s.id)))
          const resume = !!tab.sessionId && existing.get(key)!.has(tab.sessionId)
          const launch: SessionLaunch = resume ? { mode: 'resume', id: tab.sessionId! } : { mode: 'new' }
          const newSessionId = resume ? undefined : crypto.randomUUID()
          const id = await window.api.pty.create({ projectId: tab.projectId, worktreePath: tab.worktreePath, kind: 'claude', cols: 100, rows: 30, session: launch, newSessionId, groupId: tab.groupId })
          created.push({ id, kind: 'claude', ...base, launch, groupId: tab.groupId, sessionId: resume ? tab.sessionId : newSessionId })
          termIdAt.push(id)
        }
      } catch (e) {
        termIdAt.push(undefined)
        failures.push(`${tab.title}: ${errMsg(e)}`)
      }
    }
    termsRef.current = [...termsRef.current, ...created]
    setTerms(termsRef.current)
    updateLayout(() => restoreLayout(ws, termIdAt))
    rearrange() // a saved tab may belong to another space by now
    for (const key of new Set([...c.projects.map((p) => p.id), ...Object.keys(c.ui.collapsed)])) {
      if (!!configRef.current!.ui.collapsed[key] !== !!ws.collapsed[key]) setCollapsed(key, !!ws.collapsed[key])
    }
    if (ws.sidebarW) {
      setSidebarW(ws.sidebarW)
      try { localStorage.setItem('wt.sidebarW', String(ws.sidebarW)) } catch { /* not persisted */ }
    }
    if (ws.appTheme && ws.appTheme !== c.settings.appTheme) {
      const st = await window.api.saveSettings({ appTheme: ws.appTheme })
      setConfig((cur) => (cur ? { ...cur, settings: st } : cur))
    }
    created.filter((t) => t.kind === 'claude').forEach((t) => setTimeout(() => void refreshSessions(t.projectId, t.worktreePath), 3000))
    if (failures.length) setToast(`Opened “${ws.name}”, but ${failures.length} tab(s) could not start:\n${failures.slice(0, 4).join('\n')}`)
    else setWorkspacesOpen(false)
  }

  const askRename = (req: Omit<RenameReq, 'save'> & { save: (v: string | null) => Promise<void> }) =>
    setRenameFor({ ...req, save: async (v) => { try { await req.save(v); await reloadConfig() } catch (e) { showError(e) } } })
  const renameProject = (p: Project) => askRename({ title: 'Rename project', initial: p.name, required: true, save: (v) => window.api.renameProject(p.id, v ?? p.name) })
  const renameWorktree = (p: Project, wt: Worktree) =>
    askRename({ title: 'Rename worktree (display name only)', initial: worktreeLabel(p, wt), required: false, placeholder: wt.branch ?? '', save: (v) => window.api.setWorktreeName(p.id, wt.path, v) })
  const renameSession = (p: Project, id: string, current: string) =>
    askRename({ title: 'Rename session (display name only)', initial: current, required: false, save: (v) => window.api.setSessionName(p.id, id, v) })
  const renameTerm = (id: string) => {
    const t = termsRef.current.find((x) => x.id === id)
    if (!t) return
    const p = configRef.current?.projects.find((x) => x.id === t.projectId)
    askRename({
      title: 'Rename tab',
      initial: t.title,
      required: true,
      save: async (v) => {
        const title = v ?? t.title
        termsRef.current = termsRef.current.map((x) => (x.id === id ? { ...x, title } : x))
        setTerms(termsRef.current)
        // A resumed Claude session keeps the name in the history list too.
        if (p && t.launch?.mode === 'resume') await window.api.setSessionName(p.id, t.launch.id, title)
      }
    })
  }
  const wtOf = (t: Term): { p: Project; wt: Worktree } | undefined => {
    const p = configRef.current?.projects.find((x) => x.id === t.projectId)
    const wt = worktreesRef.current[t.projectId]?.find((w) => w.path === t.worktreePath)
    return p && wt ? { p, wt } : undefined
  }

  return { applySpaces, addProject, removeProject, setCollapsed, toggleMute, saveEditorSettings, openEditor, openProjectEditor, selProject, activeGroup, activeMember, selWt, termById, wtLabel, reloadConfig, saveWorkspace, openWorkspace, askRename, renameProject, renameWorktree, renameSession, renameTerm, wtOf }
}

export type M4 = M3 & ReturnType<typeof useProjectActions>
