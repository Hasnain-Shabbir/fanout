import { aggregate } from '@shared/statusRank'
import type { ToolStatus } from '@shared/tools'
import type { Config, Group, GroupMember, Project, PtyStatus, SavedWorkspace, ServerInfo, SessionLaunch, SessionMeta, SessionUsage, StatusSnapshot, Worktree, WorktreeGitStatus } from '@shared/types'
import { Bell, BellOff, BookOpenText, Bookmark, ChevronRight, Code, Columns2, Ellipsis, Equal, ExternalLink, FileText, Folder, FolderGit2, FolderOpen, FolderTree, GitBranch, GitCompare, Globe, GripVertical, History, Layers, LayoutGrid, PanelLeft, Pencil, Plus, RefreshCw, Search, Server, Settings as SettingsIcon, Sparkles, Square, SquareTerminal, Tags, Trash2, Webhook, Wrench, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import fanoutMark from '../assets/brand/symbol-accent.svg'
import { Tooltip } from '../components/ui/Tooltip'
import { Ico, IconButton, Kbd, PopMenu, menuAt, tintFor } from '../components/ui/primitives'
import type { MenuItem, MenuState } from '../components/ui/primitives'
import { ChangesView } from '../features/diff/ChangesView'
import { FilesView } from '../features/files/FilesView'
import { GroupFilesView } from '../features/groups/GroupFilesView'
import { GroupPromptDialog } from '../features/groups/GroupPromptDialog'
import type { PromptReq } from '../features/groups/GroupPromptDialog'
import { GroupsDialog } from '../features/groups/GroupsDialog'
import { HooksDialog } from '../features/hooks/HooksDialog'
import { PaneHead } from '../features/panes/PaneHead'
import { GroupDialog } from '../features/projects/GroupDialog'
import { ProjectSetupDialog } from '../features/projects/ProjectSetupDialog'
import { RenameDialog } from '../features/projects/RenameDialog'
import { QuickSwitcher } from '../features/quickswitch/QuickSwitcher'
import { ReplyView } from '../features/reply/ReplyView'
import { ServersDialog } from '../features/servers/ServersDialog'
import { SettingsDialog } from '../features/settings/SettingsDialog'
import { GitBadges, ServerBadges } from '../features/sidebar/Badges'
import { RunningStrip } from '../features/sidebar/RunningStrip'
import type { RunningRow } from '../features/sidebar/RunningStrip'
import { ContextDialog } from '../features/terminal/ContextDialog'
import { TerminalView } from '../features/terminal/TerminalView'
import { WorkspaceDialog } from '../features/workspaces/WorkspaceDialog'
import { WorkspacesDialog } from '../features/workspaces/WorkspacesDialog'
import { CreateDialog } from '../features/worktrees/CreateDialog'
import { RemoveDialog } from '../features/worktrees/RemoveDialog'
import { fmtTok } from '../lib/format'
import { summarizeGroup } from '../lib/groupStatus'
import { sessionLabel, worktreeLabel } from '../lib/names'
import { MAX_PANES, activateTerm, addTab, closePane, collapseEmpty, computeLayout, equalize, focusPane, focusedTerm, initialLayout, leaves, moveTab, neighborPane, newSwipe, paneCount, paneOfTerm, ratioFromPointer, removeTerm, replaceTerm, setRatio, splitPane, stepTab, swipeStep, tileGrid } from '../lib/panes'
import type { Dir, Divider, Layout } from '../lib/panes'
import { keyToAction } from '../lib/shortcuts'
import { applyAppTheme } from '../lib/theme'
import { timeAgo } from '../lib/time'
import { cycleIndex, groupKey, groupSections, isProjectVisible, visibleWorktrees } from '../lib/tree'
import { restoreLayout, snapshotWorkspace } from '../lib/workspaces'
import { DRAG_MIME, Dot, EMPTY_SNAP, STATUS_LABEL, body, errMsg, frame, keyOf, kindIcon, pct, shortTitle } from './helpers'
import type { Drag, RenameReq, Sel, Term, Zone } from './types'

export function App() {
  const [config, setConfig] = useState<Config | null>(null)
  const [worktrees, setWorktrees] = useState<Record<string, Worktree[]>>({})
  const [gitStatus, setGitStatus] = useState<Record<string, Record<string, WorktreeGitStatus>>>({})
  const [servers, setServers] = useState<Record<string, Record<string, ServerInfo[]>>>({}) // project -> worktree path -> listening servers
  const [snap, setSnap] = useState<StatusSnapshot>(EMPTY_SNAP)
  const [terms, setTerms] = useState<Term[]>([])
  const [layout, setLayout] = useState<Layout>(initialLayout)
  const [toast, setToast] = useState<string | null>(null)
  // Toasts clear themselves (longer for long messages); a new message restarts the timer.
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), Math.min(12000, 4000 + toast.length * 40))
    return () => clearTimeout(t)
  }, [toast])
  // Sidebar width: per-viewer UI preference, kept in localStorage (no config schema change).
  const [sidebarW, setSidebarW] = useState<number>(() => {
    try {
      const n = Number(localStorage.getItem('wt.sidebarW'))
      return Number.isFinite(n) && n >= 200 && n <= 640 ? n : 264
    } catch {
      return 264
    }
  })
  const startSidebarResize = (e: React.MouseEvent) => {
    e.preventDefault()
    const startX = e.clientX
    const startW = sidebarW
    let w = startW
    const move = (ev: MouseEvent) => {
      w = Math.min(640, Math.max(200, startW + ev.clientX - startX))
      setSidebarW(w)
    }
    const up = () => {
      window.removeEventListener('mousemove', move)
      window.removeEventListener('mouseup', up)
      document.body.classList.remove('resizing')
      try { localStorage.setItem('wt.sidebarW', String(w)) } catch { /* private mode: not persisted */ }
    }
    document.body.classList.add('resizing')
    window.addEventListener('mousemove', move)
    window.addEventListener('mouseup', up)
  }
  const [createFor, setCreateFor] = useState<Project | null>(null)
  const [removeFor, setRemoveFor] = useState<{ p: Project; wt: Worktree } | null>(null)
  const [groupFor, setGroupFor] = useState<Project | null>(null)
  const [renameFor, setRenameFor] = useState<RenameReq | null>(null)
  const [groupsOpen, setGroupsOpen] = useState(false)
  const [promptFor, setPromptFor] = useState<PromptReq | null>(null)
  const [setupFor, setSetupFor] = useState<Project | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [tools, setTools] = useState<ToolStatus[] | null>(null)
  const [toolsDismissed, setToolsDismissed] = useState<Record<string, boolean>>({})
  const [switcher, setSwitcher] = useState(false)
  const [exits, setExits] = useState<Record<string, number>>({}) // pty id -> exit code (kept apart from terms: a fast-failing claude can exit before its tab is added)
  const [sessions, setSessions] = useState<Record<string, SessionMeta[]>>({}) // worktree key -> sessions
  const [sessionErr, setSessionErr] = useState<Record<string, string>>({})
  const [sessionsOpen, setSessionsOpen] = useState<Record<string, boolean>>({})
  const [wtClosed, setWtClosed] = useState<Record<string, boolean>>({}) // worktree key -> its open sessions are folded away in the tree
  const [hooksFor, setHooksFor] = useState<Project | null>(null)
  const [workspaceOpen, setWorkspaceOpen] = useState(false)
  const [serversOpen, setServersOpen] = useState(false)
  const [workspacesOpen, setWorkspacesOpen] = useState(false)
  const [contextFor, setContextFor] = useState<{ projectId: string; path: string; sessionId: string } | null>(null)
  const [usage, setUsage] = useState<SessionUsage | null>(null)
  const [menu, setMenu] = useState<MenuState | null>(null)
  const [drag, setDrag] = useState<Drag | null>(null)
  const [dropHint, setDropHint] = useState<{ paneId: string; zone: Zone } | null>(null)
  const [resizing, setResizing] = useState(false)
  const termsRef = useRef(terms)
  termsRef.current = terms
  const layoutRef = useRef(layout)
  layoutRef.current = layout
  const configRef = useRef(config)
  configRef.current = config
  const worktreesRef = useRef(worktrees)
  worktreesRef.current = worktrees
  const snapRef = useRef(snap)
  snapRef.current = snap
  const sessionsOpenRef = useRef(sessionsOpen)
  sessionsOpenRef.current = sessionsOpen
  const areaRef = useRef<HTMLDivElement>(null)
  const bindingsRef = useRef<Record<string, string> | undefined>(undefined)

  const showError = useCallback((e: unknown) => {
    setToast(errMsg(e))
  }, [])

  /** Layout changes always go through here so the ref (read by async code) never lags the state. */
  const updateLayout = useCallback((f: (l: Layout) => Layout) => {
    const next = f(layoutRef.current)
    layoutRef.current = next
    setLayout(next)
  }, [])

  // The "current" worktree is simply the one that owns the terminal shown in the focused pane: one source of truth, so
  // "new session" can never land in a different project than the one you are looking at.
  const activeId = focusedTerm(layout)
  const activeTerm = terms.find((t) => t.id === activeId)
  const sel: Sel | null = activeTerm ? { projectId: activeTerm.projectId, path: activeTerm.worktreePath } : null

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

  // Remember which ptys have exited so their tab can show "Session ended".
  useEffect(() => window.api.pty.onExit((id, code) => setExits((e) => ({ ...e, [id]: code }))), [])

  // Cheap git polling: only expanded projects, only while the window is visible, every gitPollMs (>= 5s).
  const pollMs = Math.max(5000, config?.settings.gitPollMs ?? 12000)
  useEffect(() => {
    if (!config) return
    const id = setInterval(() => {
      if (document.visibilityState !== 'visible') return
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

  /**
   * Shows (or starts) a terminal for the worktree and makes it current. It opens as a tab in `paneId` (default: the
   * focused pane). Resolves to that terminal's id (undefined if it failed to start).
   */
  const openTerminal = useCallback(
    async (p: Project, wt: Worktree, kind: 'claude' | 'shell', forceNew = false, launch?: SessionLaunch, label?: string, paneId?: string, group?: { id: string; title: string }): Promise<string | undefined> => {
      const existing = termsRef.current.filter((t) => t.projectId === p.id && t.worktreePath === wt.path)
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
        const id = await window.api.pty.create({ projectId: p.id, worktreePath: wt.path, kind, cols: 100, rows: 30, session: launch, groupId: group?.id, newSessionId })
        const n = existing.filter((t) => t.kind === kind && (!t.launch || t.launch.mode === 'new')).length
        const title =
          launch?.mode === 'resume' ? `resume: ${shortTitle(label ?? launch.id.slice(0, 8))}` : launch?.mode === 'continue' ? 'continue' : kind === 'claude' ? (n ? `claude ${n + 1}` : 'claude') : n ? `shell ${n + 1}` : 'shell'
        const term: Term = { id, projectId: p.id, worktreePath: wt.path, kind, title: group?.title ?? title, launch, groupId: group?.id, sessionId: launch?.mode === 'resume' ? launch.id : newSessionId }
        termsRef.current = [...termsRef.current, term]
        setTerms(termsRef.current)
        updateLayout((l) => addTab(l, id, paneId))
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
        termsRef.current = [...termsRef.current, { id, projectId: p.id, worktreePath: wt.path, kind: 'shell', title: 'setup' }]
        setTerms(termsRef.current)
        updateLayout((l) => addTab(l, id))
      } catch (e) {
        showError(e)
      }
    },
    [showError, updateLayout]
  )

  /** Replace an ended Claude terminal with a fresh pty in the same tab slot. */
  const respawn = async (t: Term, launch: SessionLaunch | undefined) => {
    try {
      const newSessionId = !launch || launch.mode === 'new' ? crypto.randomUUID() : undefined
      const id = await window.api.pty.create({ projectId: t.projectId, worktreePath: t.worktreePath, kind: 'claude', cols: 100, rows: 30, session: launch, groupId: t.groupId, newSessionId })
      window.api.pty.kill(t.id) // already dead; makes main forget its status entry
      const title = launch?.mode === 'continue' ? 'continue' : t.title
      const sessionId = launch?.mode === 'resume' ? launch.id : newSessionId
      setTerms((ts) => ts.map((x) => (x.id === t.id ? { ...x, id, launch, title, sessionId } : x)))
      updateLayout((l) => replaceTerm(l, t.id, id))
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

  // Clicking a notification focuses that worktree.
  useEffect(
    () =>
      window.api.onNotifyFocus((projectId, path) => {
        const p = configRef.current?.projects.find((x) => x.id === projectId)
        const wt = worktreesRef.current[projectId]?.find((w) => w.path === path)
        if (p && wt) void openTerminal(p, wt, 'claude')
      }),
    [openTerminal]
  )

  /** Open (or show) the diff tab of a worktree, in `paneId` or the focused pane. One diff tab per worktree. */
  const openDiff = (p: Project, wt: Worktree, paneId?: string) => {
    const existing = termsRef.current.find((t) => t.kind === 'diff' && t.projectId === p.id && t.worktreePath === wt.path)
    if (existing) return updateLayout((l) => (paneOfTerm(l, existing.id) ? activateTerm(l, existing.id) : addTab(l, existing.id, paneId)))
    const id = `diff-${crypto.randomUUID()}`
    termsRef.current = [...termsRef.current, { id, projectId: p.id, worktreePath: wt.path, kind: 'diff', title: 'changes' }]
    setTerms(termsRef.current)
    updateLayout((l) => addTab(l, id, paneId))
  }

  /** Open (or show) the read-only "latest reply" tab of a worktree. One per worktree; it re-reads when shown. */
  const openReply = (p: Project, wt: Worktree, paneId?: string) => {
    const existing = termsRef.current.find((t) => t.kind === 'reply' && t.projectId === p.id && t.worktreePath === wt.path)
    if (existing) return updateLayout((l) => (paneOfTerm(l, existing.id) ? activateTerm(l, existing.id) : addTab(l, existing.id, paneId)))
    const id = `reply-${crypto.randomUUID()}`
    termsRef.current = [...termsRef.current, { id, projectId: p.id, worktreePath: wt.path, kind: 'reply', title: 'reply' }]
    setTerms(termsRef.current)
    updateLayout((l) => addTab(l, id, paneId))
  }

  /** Open (or show) the read-only file tree tab of a worktree. One per worktree; it re-reads when shown. */
  const openFiles = (p: Project, wt: Worktree, paneId?: string) => {
    const existing = termsRef.current.find((t) => t.kind === 'files' && t.projectId === p.id && t.worktreePath === wt.path)
    if (existing) return updateLayout((l) => (paneOfTerm(l, existing.id) ? activateTerm(l, existing.id) : addTab(l, existing.id, paneId)))
    const id = `files-${crypto.randomUUID()}`
    termsRef.current = [...termsRef.current, { id, projectId: p.id, worktreePath: wt.path, kind: 'files', title: 'files' }]
    setTerms(termsRef.current)
    updateLayout((l) => addTab(l, id, paneId))
  }

  // "Show in tree" (from the diff tab): open the worktree's Files tab beside it and ask it to reveal the file.
  const [filesReveal, setFilesReveal] = useState<Record<string, { path: string; n: number }>>({})
  const revealInTree = (fromTermId: string, projectId: string, worktreePath: string, path: string) => {
    const p = config?.projects.find((x) => x.id === projectId)
    const wt = worktrees[projectId]?.find((w) => w.path === worktreePath)
    if (!p || !wt) return
    openFiles(p, wt, paneOfTerm(layoutRef.current, fromTermId) ?? undefined)
    const t = termsRef.current.find((x) => x.kind === 'files' && x.projectId === projectId && x.worktreePath === worktreePath)
    if (t) setFilesReveal((m) => ({ ...m, [t.id]: { path, n: (m[t.id]?.n ?? 0) + 1 } }))
  }

  /** Open (or show) the editable files of a group's own folder. One tab per group; anchored on the first member's worktree. */
  const openGroupFiles = (g: Group, paneId?: string) => {
    const existing = termsRef.current.find((t) => t.kind === 'gfiles' && t.groupId === g.id)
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
    const k = termsRef.current.find((t) => t.id === id)?.kind
    if (k !== 'diff' && k !== 'reply' && k !== 'files' && k !== 'gfiles') window.api.pty.kill(id)
    termsRef.current = termsRef.current.filter((t) => t.id !== id)
    setTerms(termsRef.current)
    updateLayout((l) => collapseEmpty(removeTerm(l, id)))
  }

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
    const open = termsRef.current.length
    if (open > 0 && !window.confirm(`Opening “${ws.name}” closes the ${open} tab(s) that are open now. Running Claude sessions end; you can resume them from History.`)) return
    for (const t of [...termsRef.current]) closeTerm(t.id)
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
    termsRef.current = created
    setTerms(created)
    updateLayout(() => restoreLayout(ws, termIdAt))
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

  // ---- panes ----

  // Two-finger horizontal swipe over a terminal moves focus to the pane on that side (like switching splits in iTerm2).
  // Capture phase so it runs before xterm; only clearly horizontal gestures are taken, vertical scrolling is untouched.
  useEffect(() => {
    const area = areaRef.current
    if (!area) return
    const swipe = newSwipe()
    const onWheel = (e: WheelEvent) => {
      if (!(e.target as Element | null)?.closest?.('.term')) return
      if (e.ctrlKey || Math.abs(e.deltaX) < Math.abs(e.deltaY) * 1.5) {
        swipeStep(swipe, e, e.timeStamp) // keeps the gesture clock honest
        return
      }
      e.preventDefault()
      e.stopPropagation()
      const dir = swipeStep(swipe, e, e.timeStamp)
      if (!dir) return
      const l = layoutRef.current
      const to = neighborPane(computeLayout(l.tree).rects, l.focus, dir)
      if (to) updateLayout((cur) => focusPane(cur, to))
      else {
        // No pane on that side: swipe through the focused pane's tabs instead (single pane = switch session).
        const next = stepTab(layoutRef.current, dir === 'right' ? 'right' : 'left')
        if (next) updateLayout(() => next)
      }
    }
    area.addEventListener('wheel', onWheel, { capture: true, passive: false })
    return () => area.removeEventListener('wheel', onWheel, { capture: true })
  }, [updateLayout, config !== null])

  const focusTerm = (id: string) => updateLayout((l) => (focusedTerm(l) === id ? l : activateTerm(l, id)))

  /** Context for "new tab here": the pane's own active terminal, else whatever is current. */
  const contextOf = (paneId: string) => {
    const l = layoutRef.current
    const id = l.panes[paneId]?.active ?? l.panes[paneId]?.tabs[0] ?? focusedTerm(l)
    const t = termsRef.current.find((x) => x.id === id)
    return t ? wtOf(t) : undefined
  }
  const newInPane = (paneId: string, kind: 'claude' | 'shell') => {
    const c = contextOf(paneId)
    if (!c) return setToast('Click a worktree in the sidebar first.')
    updateLayout((l) => focusPane(l, paneId))
    void openTerminal(c.p, c.wt, kind, true, kind === 'claude' ? { mode: 'new' } : undefined, undefined, paneId)
  }
  /** Split a pane and start a fresh Claude session of the same worktree in the new half. */
  const splitPaneWith = (paneId: string, dir: Dir) => {
    const r = splitPane(layoutRef.current, paneId, dir)
    if (!r) return setToast(`At most ${MAX_PANES} panes.`)
    const c = contextOf(paneId)
    layoutRef.current = r.layout
    setLayout(r.layout)
    if (c) void openTerminal(c.p, c.wt, 'claude', true, { mode: 'new' }, undefined, r.paneId)
  }
  /** "Beside" on a worktree row: that worktree's Claude in a new pane to the right of the focused one. */
  /**
   * Open a group: one Claude per member, each in its own pane, started with the group folder and a role pointer (main builds the
   * arguments from config). A member that already has a live group session is shown instead of started twice.
   */
  const openGroup = async (g: Group) => {
    const c = configRef.current
    const resolved = g.members.map((m) => {
      const p = c?.projects.find((x) => x.id === m.projectId)
      const wt = worktreesRef.current[m.projectId]?.find((w) => w.path === m.worktreePath)
      return p && wt ? { m, p, wt } : null
    })
    const ok = resolved.filter((x): x is NonNullable<typeof x> => !!x)
    if (ok.length === 0) return setToast('None of this group’s worktrees exist any more. Edit the group.')
    if (ok.length < g.members.length) setToast(`${g.members.length - ok.length} worktree(s) of this group no longer exist; opening the rest.`)
    let pane: string | undefined
    for (const [i, r] of ok.entries()) {
      const live = termsRef.current.find((t) => t.groupId === g.id && t.projectId === r.p.id && t.worktreePath === r.wt.path && t.kind === 'claude' && exits[t.id] === undefined)
      if (live) {
        updateLayout((l) => (paneOfTerm(l, live.id) ? activateTerm(l, live.id) : addTab(l, live.id)))
        pane = paneOfTerm(layoutRef.current, live.id) ?? pane
        continue
      }
      let target: string | undefined
      if (i > 0 && pane) {
        const sp = splitPane(layoutRef.current, pane, 'row')
        if (!sp) {
          setToast(`At most ${MAX_PANES} panes.`)
          break
        }
        layoutRef.current = sp.layout
        setLayout(sp.layout)
        target = sp.paneId
      }
      const id = await openTerminal(r.p, r.wt, 'claude', true, { mode: 'new' }, undefined, target, { id: g.id, title: r.m.role })
      if (id) pane = paneOfTerm(layoutRef.current, id) ?? target ?? pane
      else if (target) updateLayout((l) => collapseEmpty(l))
    }
    if (ok.length > 2) updateLayout(tileGrid)
  }

  /** Build the text for a handoff button (in main, from the group's config) and show it for review. Nothing is typed until the user confirms. */
  const askGroupPrompt = async (g: Group, me: GroupMember, action: PromptReq['action'], to?: GroupMember) => {
    try {
      const r = await window.api.groupPrompt(g.id, action, me.worktreePath, to?.worktreePath)
      const live = termsRef.current.filter((t) => t.groupId === g.id && t.projectId === r.target.projectId && t.worktreePath === r.target.worktreePath && t.kind === 'claude' && exits[t.id] === undefined)
      const pick = live.find((t) => t.id === activeId) ?? live[live.length - 1]
      setPromptFor({ group: g, action, text: r.text, role: r.target.role, termId: pick?.id ?? null })
    } catch (e) {
      showError(e)
    }
  }
  const groupMenu = (g: Group, me: GroupMember): MenuItem[] => [
    { label: 'Build the brief', icon: FileText, hint: 'this session', testid: 'gp-brief', onClick: () => void askGroupPrompt(g, me, 'brief') },
    { label: 'Record what I implemented', icon: FileText, hint: 'this session', testid: 'gp-implemented', onClick: () => void askGroupPrompt(g, me, 'implemented') },
    { label: 'Record the API contract', icon: FileText, hint: 'this session', testid: 'gp-contract', onClick: () => void askGroupPrompt(g, me, 'contract') },
    { label: 'Record a decision (ADR)', icon: FileText, hint: 'this session', testid: 'gp-decision', onClick: () => void askGroupPrompt(g, me, 'decision') },
    { sep: true },
    ...g.members.filter((m) => m !== me).flatMap((m): MenuItem[] => [
      { label: `Tell ${m.role}…`, icon: Sparkles, testid: `gp-tell-${m.role}`, onClick: () => void askGroupPrompt(g, me, 'tell', m) },
      { label: `Hand off to ${m.role}…`, icon: Sparkles, testid: `gp-handoff-${m.role}`, onClick: () => void askGroupPrompt(g, me, 'handoff', m) }
    ]),
    { sep: true },
    { label: 'Edit group files', icon: FileText, testid: 'group-edit-files', onClick: () => openGroupFiles(g, layoutRef.current.focus) },
    { label: 'Open the group folder', icon: FolderOpen, onClick: () => void window.api.groupOpen(g.id, 'finder').catch(showError) },
    { label: 'Manage groups…', icon: Layers, onClick: () => setGroupsOpen(true) }
  ]

  const splitWithWorktree = async (p: Project, wt: Worktree) => {
    const r = splitPane(layoutRef.current, layoutRef.current.focus, 'row')
    if (!r) return setToast(`At most ${MAX_PANES} panes.`)
    layoutRef.current = r.layout
    setLayout(r.layout)
    const id = await openTerminal(p, wt, 'claude', false, undefined, undefined, r.paneId)
    if (id) updateLayout((l) => collapseEmpty(addTab(l, id, r.paneId)))
    else updateLayout((l) => collapseEmpty(l))
  }

  const dropOn = async (paneId: string, zone: Zone, d: Drag) => {
    let target = paneId
    if (zone !== 'center') {
      const r = splitPane(layoutRef.current, paneId, zone === 'left' || zone === 'right' ? 'row' : 'col', zone === 'left' || zone === 'top')
      if (!r) return setToast(`At most ${MAX_PANES} panes.`)
      layoutRef.current = r.layout
      setLayout(r.layout)
      target = r.paneId
    }
    if (d.kind === 'term') {
      updateLayout((l) => collapseEmpty(addTab(l, d.id, target)))
      return
    }
    const p = configRef.current?.projects.find((x) => x.id === d.projectId)
    const wt = worktreesRef.current[d.projectId]?.find((w) => w.path === d.path)
    if (!p || !wt) return
    const id = await openTerminal(p, wt, 'claude', false, undefined, undefined, target)
    updateLayout((l) => collapseEmpty(id ? addTab(l, id, target) : l))
  }
  const zoneAt = (e: React.DragEvent<HTMLElement>): Zone => {
    const r = e.currentTarget.getBoundingClientRect()
    const x = (e.clientX - r.left) / r.width
    const y = (e.clientY - r.top) / r.height
    const nx = Math.min(x, 1 - x)
    const ny = Math.min(y, 1 - y)
    if (Math.min(nx, ny) > 0.24) return 'center'
    return nx < ny ? (x < 0.5 ? 'left' : 'right') : y < 0.5 ? 'top' : 'bottom'
  }
  const endDrag = () => {
    setDrag(null)
    setDropHint(null)
  }

  const startResize = (e: React.MouseEvent, d: Divider) => {
    e.preventDefault()
    const area = areaRef.current
    if (!area) return
    setResizing(true)
    document.body.style.cursor = d.dir === 'row' ? 'col-resize' : 'row-resize'
    const move = (ev: MouseEvent) => {
      const r = area.getBoundingClientRect()
      const ratio = ratioFromPointer(d, (ev.clientX - r.left) / r.width, (ev.clientY - r.top) / r.height)
      updateLayout((l) => setRatio(l, d.id, ratio))
    }
    const up = () => {
      window.removeEventListener('mousemove', move)
      window.removeEventListener('mouseup', up)
      document.body.style.cursor = ''
      setResizing(false)
    }
    window.addEventListener('mousemove', move)
    window.addEventListener('mouseup', up)
  }

  /** ⌘J / the "needs you" line: jump to the next terminal that is waiting for you. */
  const jumpAttention = () => {
    const waiting = termsRef.current.filter((t) => snapRef.current.pty[t.id] === 'needs-input')
    if (!waiting.length) return
    const i = waiting.findIndex((t) => t.id === focusedTerm(layoutRef.current))
    focusTerm(waiting[(i + 1) % waiting.length].id)
  }

  // ---- keyboard shortcuts (spec 4.7a). `act` is refreshed every render so handlers never see stale state. ----
  const act = useRef<(a: string) => void>(() => undefined)
  act.current = (action: string) => {
    const c = config
    if (!c) return
    const dialogOpen = serversOpen || workspacesOpen || !!contextFor || switcher || createFor || removeFor || groupFor || setupFor || hooksFor || workspaceOpen
    if (action === 'quick-switch') return setSwitcher((v) => !v)
    if (action === 'open-settings') {
      if (!dialogOpen) setSettingsOpen((v) => !v)
      return
    }
    if (dialogOpen || settingsOpen) return // a dialog owns the keyboard
    const visible = visibleWorktrees(c.projects, worktrees, c.ui.collapsed)
    const goto = (v?: { p: Project; wt: Worktree }) => v && void openTerminal(v.p, v.wt, 'claude')
    if (action.startsWith('jump:')) return goto(visible[Number(action.slice(5)) - 1])
    switch (action) {
      case 'prev-worktree':
      case 'next-worktree': {
        const cur = visible.findIndex((v) => sel && v.p.id === sel.projectId && v.wt.path === sel.path)
        const i = cycleIndex(cur, visible.length, action === 'next-worktree' ? 1 : -1)
        return goto(visible[i])
      }
      case 'new-shell':
        newInPane(layoutRef.current.focus, 'shell')
        return
      case 'group-files': {
        const t = activeTerm
        const groups = configRef.current?.groups ?? []
        const mine = !t ? groups : t.groupId ? groups.filter((g) => g.id === t.groupId) : groups.filter((g) => g.members.some((m) => m.projectId === t.projectId && m.worktreePath === t.worktreePath))
        if (mine.length === 1) return openGroupFiles(mine[0], layoutRef.current.focus)
        return setToast(mine.length === 0 ? (t ? 'This worktree is not in a group.' : 'No groups yet.') : 'Several groups match: use the group menu.')
      }
      case 'new-claude':
        newInPane(layoutRef.current.focus, 'claude')
        return
      case 'close-tab': {
        const t = activeTerm
        if (!t) return
        const st = snap.pty[t.id]
        if (t.kind === 'claude' && (st === 'working' || st === 'needs-input') && !window.confirm(`"${t.title}" looks ${STATUS_LABEL[st]}. Close it and end the session?`)) return
        return closeTerm(t.id)
      }
      case 'toggle-split':
        if (paneCount(layoutRef.current) > 1) return updateLayout((l) => closePane(l, l.focus))
        return splitPaneWith(layoutRef.current.focus, 'row')
      case 'split-down':
        return splitPaneWith(layoutRef.current.focus, 'col')
      case 'next-attention':
        return jumpAttention()
      case 'new-worktree':
        return setCreateFor(selProject ?? c.projects[0] ?? null)
      case 'open-editor':
        if (selProject && selWt) void openEditor(selProject, selWt)
        return
      case 'open-diff':
        if (selProject && selWt) openDiff(selProject, selWt)
        return
      case 'toggle-sidebar': {
        const hidden = !c.ui.sidebarHidden
        const next = { ...c, ui: { ...c.ui, sidebarHidden: hidden } }
        configRef.current = next
        setConfig(next)
        void window.api.setSidebarHidden(hidden)
      }
    }
  }
  useEffect(() => {
    // Capture phase so shortcuts win over xterm, which otherwise swallows Cmd+key combos.
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as Element | null)?.closest?.('[data-keyrec]')) return // recording a new shortcut in Settings
      const a = keyToAction(e, bindingsRef.current)
      if (!a) return
      e.preventDefault()
      e.stopPropagation()
      if (!e.repeat) act.current(a)
    }
    window.addEventListener('keydown', onKey, true)
    const off = window.api.onAction((a) => act.current(a))
    return () => {
      window.removeEventListener('keydown', onKey, true)
      off()
    }
  }, [])

  bindingsRef.current = config?.settings.keybindings
  // Context chip: read the newest reply's token usage when the selection changes and when its status settles (no timer).
  // (A hook: must stay above the `!config` early return.)
  const themeId = config?.settings.appTheme
  useEffect(() => applyAppTheme(themeId ?? 'midnight'), [themeId])
  const usageKey = selProject && selWt ? `${selProject.id}\n${selWt.path}` : ''
  const usageStatus = sel ? snap.worktree[`${sel.projectId}::${sel.path}`] : undefined
  useEffect(() => {
    if (!usageKey) return setUsage(null)
    const [pid, path] = usageKey.split('\n')
    let live = true
    window.api.sessionUsage(pid, path).then((u) => live && setUsage(u), () => live && setUsage(null))
    return () => { live = false }
  }, [usageKey, usageStatus])

  if (!config) return <div className="empty">Loading…</div>

  const wtStatus = (p: Project, wt: Worktree) => snap.worktree[keyOf({ projectId: p.id, path: wt.path })]
  const projectStatus = (p: Project) => aggregate((worktrees[p.id] ?? []).map((w) => wtStatus(p, w)).filter((s): s is PtyStatus => !!s))
  const closeSwitcher = () => {
    setSwitcher(false)
    requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>('.term[data-visible="true"][data-focused="true"] textarea')?.focus())
  }
  const needsCount = Object.values(snap.pty).filter((s) => s === 'needs-input').length
  const toggleSidebar = () => act.current('toggle-sidebar')
  const stop = (f: () => void) => (e: React.MouseEvent) => {
    e.stopPropagation()
    f()
  }
  const popup = (e: React.MouseEvent<HTMLElement>, items: MenuItem[]) => {
    e.stopPropagation()
    setMenu(menuAt(e, items))
  }

  const projectMenu = (p: Project): MenuItem[] => [
    { label: 'Open all worktrees in VS Code', icon: Code, onClick: () => void openProjectEditor(p), testid: 'project-open-vscode' },
    { label: 'New worktree…', icon: Plus, onClick: () => setCreateFor(p) },
    { label: 'Rename project…', icon: Pencil, onClick: () => renameProject(p), testid: 'project-rename' },
    { label: 'Refresh', icon: RefreshCw, onClick: () => void refreshProject(p) },
    { sep: true },
    { label: p.muted ? 'Unmute notifications' : 'Mute notifications', icon: p.muted ? BellOff : Bell, on: !!p.muted, onClick: () => void toggleMute(p), testid: 'project-mute' },
    { label: p.group ? `Group: ${p.group}` : 'Set group…', icon: Tags, onClick: () => setGroupFor(p) },
    { label: 'Project settings…', icon: Wrench, onClick: () => setSetupFor(p), testid: 'project-settings', hint: p.postCreateCommand ? 'post-create set' : undefined },
    { label: 'Status hooks…', icon: Webhook, onClick: () => setHooksFor(p), testid: 'project-hooks' },
    { sep: true },
    { label: 'Remove project', icon: Trash2, danger: true, onClick: () => void removeProject(p) }
  ]
  const worktreeMenu = (p: Project, wt: Worktree): MenuItem[] => [
    { label: 'New Claude session', icon: Sparkles, onClick: () => void openTerminal(p, wt, 'claude', true, { mode: 'new' }) },
    { label: 'New shell', icon: SquareTerminal, onClick: () => void openTerminal(p, wt, 'shell', true) },
    { label: 'Open beside current', icon: Columns2, testid: 'wt-split', onClick: () => void splitWithWorktree(p, wt) },
    { label: 'Rename…', icon: Pencil, testid: 'wt-rename', onClick: () => renameWorktree(p, wt) },
    ...(servers[p.id]?.[wt.path] ?? []).flatMap((s): MenuItem[] => [
      { label: `Open :${s.port} in browser`, icon: Globe, hint: s.command, testid: `server-open-${s.port}`, onClick: () => void window.api.serverOpen(p.id, wt.path, s.port).catch(showError) },
      { label: `Stop ${s.command} (:${s.port})`, icon: Square, danger: true, testid: `server-stop-${s.port}`, onClick: () => { if (window.confirm(`Stop ${s.command} (pid ${s.pid}) listening on :${s.port}?`)) void window.api.serverStop(p.id, wt.path, s.pid).then(() => refreshGit(p.id)).catch(showError) } }
    ]),
    { sep: true },
    { label: 'View changes', icon: GitCompare, hint: '⇧⌘D', testid: 'wt-diff', onClick: () => openDiff(p, wt) },
    { label: 'Read latest reply', icon: BookOpenText, testid: 'wt-reply', onClick: () => openReply(p, wt) },
    { label: 'Open in VS Code', icon: Code, hint: '⇧⌘O', onClick: () => void openEditor(p, wt) },
    { label: 'Reveal in Finder', icon: ExternalLink, onClick: () => void window.api.reveal(p.id, wt.path).catch(showError) },
    ...(wt.isMain ? [] : [{ sep: true } as MenuItem, { label: 'Remove worktree…', icon: Trash2, danger: true, testid: 'wt-remove', onClick: () => setRemoveFor({ p, wt }) } as MenuItem])
  ]

  const renderProject = (p: Project, nested: boolean) => {
    const collapsed = !!config.ui.collapsed[p.id]
    const wts = worktrees[p.id] ?? []
    const ps = projectStatus(p)
    const tint = tintFor(p.id)
    return (
      <div key={p.id} className={`project ${nested ? 'nested' : ''}`}>
        <div className="project-row" data-project={p.name} onClick={() => setCollapsed(p.id, !collapsed, p)}>
          <span className="p-chip" style={{ background: tint.bg, color: tint.fg }}>
            <Ico as={collapsed ? Folder : FolderOpen} size={13} filled strokeWidth={2} />
          </span>
          <span className="project-name" title={p.repoPath}>{p.name}</span>
          {p.muted && <Ico as={BellOff} size={12} className="muted-ico" />}
          {collapsed && ps && <Dot status={ps} />}
          <span className="row-actions">
            <IconButton icon={Plus} title="New worktree" size={14} onClick={stop(() => setCreateFor(p))} />
            <IconButton icon={Ellipsis} title="Project actions" size={14} testid="project-more" onClick={(e) => popup(e, projectMenu(p))} />
          </span>
          <Ico as={ChevronRight} size={13} strokeWidth={2.4} className={`chev ${collapsed ? '' : 'open'}`} />
        </div>
        {!collapsed &&
          wts.map((wt) => {
            const wk = keyOf({ projectId: p.id, path: wt.path })
            const live = terms.filter((t) => t.projectId === p.id && t.worktreePath === wt.path)
            const active = !!sel && keyOf(sel) === wk
            const st = wtStatus(p, wt)
            const sessOpen = !!sessionsOpen[wk]
            const sessList = sessions[wk]
            const folded = !!wtClosed[wk]
            const g = gitStatus[p.id]?.[wt.path]
            return (
              <div key={wt.path} className="wt-block">
                <div
                  className={`wt-row ${active ? 'active' : ''}`}
                  data-wt={wt.branch ?? wt.path}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData(DRAG_MIME, `wt:${wk}`)
                    e.dataTransfer.effectAllowed = 'move'
                    setDrag({ kind: 'wt', projectId: p.id, path: wt.path })
                  }}
                  onDragEnd={endDrag}
                  onClick={() => void openTerminal(p, wt, 'claude')}
                >
                  <Ico as={GitBranch} size={13} className="wt-ico" filled={active} />
                  <Ico as={GripVertical} size={13} className="wt-grip" filled />
                  <span className="wt-name" title={`${worktreeLabel(p, wt)}\n${wt.path}`}>
                    {worktreeLabel(p, wt)}
                    {wt.isMain && <em>main</em>}
                  </span>
                  <GitBadges g={g} />
                  <ServerBadges list={servers[p.id]?.[wt.path]} />
                  {st && st !== 'idle' ? <Dot status={st} /> : live.length > 0 ? <Dot live /> : null}
                  <span className="row-actions">
                    <IconButton icon={Plus} title="New Claude session in this worktree" size={14} testid="wt-new-claude" onClick={stop(() => void openTerminal(p, wt, 'claude', true, { mode: 'new' }))} />
                    <IconButton icon={Ellipsis} title="More" size={14} testid="wt-more" onClick={(e) => popup(e, worktreeMenu(p, wt))} />
                  </span>
                  {live.length > 0 && (
                    <button type="button" className="chev-btn" title={folded ? 'Show open sessions' : 'Hide open sessions'} aria-label="Toggle open sessions" onClick={stop(() => setWtClosed((m) => ({ ...m, [wk]: !folded })))}>
                      <Ico as={ChevronRight} size={12} strokeWidth={2.4} className={`chev ${folded ? '' : 'open'}`} />
                    </button>
                  )}
                </div>
                <div className="kids">
                  {!folded &&
                    live.map((t) => {
                      const ts = snap.pty[t.id]
                      const shown = paneOfTerm(layout, t.id) !== undefined && layout.panes[paneOfTerm(layout, t.id)!].active === t.id
                      return (
                        <div
                          key={t.id}
                          className={`live-row ${t.id === activeId ? 'active' : shown ? 'shown' : ''}`}
                          data-testid="live-session"
                          data-kind={t.kind}
                          draggable
                          onDragStart={(e) => {
                            e.dataTransfer.setData(DRAG_MIME, t.id)
                            e.dataTransfer.effectAllowed = 'move'
                            setDrag({ kind: 'term', id: t.id })
                          }}
                          onDragEnd={endDrag}
                          onClick={() => focusTerm(t.id)}
                          onDoubleClick={() => renameTerm(t.id)}
                        >
                          <span className="live-ico"><Ico as={kindIcon(t.kind)} size={12} filled={t.id === activeId} /></span>
                          <span className="live-title">{t.title}</span>
                          {ts ? <Dot status={ts} /> : null}
                          <span className="row-actions">
                            <IconButton icon={X} title="Close session" size={12} onClick={stop(() => closeTerm(t.id))} />
                          </span>
                        </div>
                      )
                    })}
                  <div className={`live-row hist ${sessOpen ? 'open' : ''} ${sessList && sessList.length === 0 ? 'zero' : ''}`} data-testid="sessions-toggle" data-wt={wt.branch ?? wt.path} onClick={() => toggleSessions(p, wt)}>
                    <span className="live-ico"><Ico as={History} size={12} /></span>
                    <span className="live-title">History{sessList && sessList.length > 0 ? <span className="hist-n">{sessList.length}</span> : null}</span>
                    <Ico as={ChevronRight} size={11} strokeWidth={2.4} className={`chev ${sessOpen ? 'open' : ''}`} />
                  </div>
                  {sessOpen && (
                    <div className="sess-panel" data-testid="sessions-panel">
                      <div className="sess-actions">
                        <button title="Start a new Claude session (claude)" onClick={() => void openTerminal(p, wt, 'claude', true, { mode: 'new' })}>New session</button>
                        <button title="Continue the most recent session (claude --continue)" onClick={() => void openTerminal(p, wt, 'claude', true, { mode: 'continue' })}>Continue last</button>
                        <IconButton icon={RefreshCw} title="Refresh sessions" size={12} onClick={() => void refreshSessions(p.id, wt.path)} />
                      </div>
                      {sessionErr[wk] && <div className="hint indent err-text">{sessionErr[wk]}</div>}
                      {!sessList && !sessionErr[wk] && <div className="hint indent">Loading…</div>}
                      {sessList && sessList.length === 0 && <div className="hint indent">No past sessions for this worktree.</div>}
                      {sessList?.map((m) => {
                        const label = sessionLabel(p, m.id, m.title)
                        return (
                          <div
                            key={m.id}
                            className={`sess-row ${m.unreadable ? 'unreadable' : ''}`}
                            data-session={m.id}
                            title={`${label}\nResume: claude --resume ${m.id}\nRight-click to rename`}
                            onClick={() => void openTerminal(p, wt, 'claude', true, { mode: 'resume', id: m.id }, label)}
                            onContextMenu={(e) => {
                              e.preventDefault()
                              popup(e, [{ label: 'Rename session…', icon: Pencil, testid: 'session-rename', onClick: () => renameSession(p, m.id, label) }])
                            }}
                          >
                            <span className="sess-title">{label}</span>
                            <span className="sess-meta">{m.unreadable ? '' : `${m.messageCount} msg · `}{timeAgo(m.updatedAt)}</span>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        {!collapsed && wts.length === 0 && <div className="hint indent">No worktrees listed.</div>}
      </div>
    )
  }

  const selGit = selProject && selWt ? gitStatus[selProject.id]?.[selWt.path] : undefined
  const selStatus = selProject && selWt ? wtStatus(selProject, selWt) : undefined
  const { rects, dividers } = computeLayout(layout.tree)
  const paneIds = leaves(layout.tree)
  const multi = paneIds.length > 1
  const serverCount = Object.values(servers).reduce((n, byWt) => n + Object.values(byWt).reduce((m, l) => m + l.length, 0), 0)
  const runningRows: RunningRow[] = config.projects.flatMap((p) =>
    Object.entries(servers[p.id] ?? {}).flatMap(([path, list]) => {
      const wt = worktrees[p.id]?.find((w) => w.path === path)
      return list.map((server) => ({ projectId: p.id, path, label: `${p.name} / ${wt ? worktreeLabel(p, wt) : path.split('/').pop() || path}`, server }))
    })
  )
  const stopRunning = (r: RunningRow) => {
    if (window.confirm(`Stop ${r.server.command} (pid ${r.server.pid}) listening on :${r.server.port}?`)) void window.api.serverStop(r.projectId, r.path, r.server.pid).then(() => refreshGit(r.projectId)).catch(showError)
  }
  const termPane = (id: string) => paneOfTerm(layout, id)

  return (
    <div className={`app ${config.ui.sidebarHidden ? 'no-sidebar' : ''}`}>
      {!config.ui.sidebarHidden && (
        <aside className="sidebar" style={{ width: sidebarW }}>
          <div className="sb-resize" onMouseDown={startSidebarResize} onDoubleClick={() => { setSidebarW(264); try { localStorage.removeItem('wt.sidebarW') } catch { /* ignore */ } }} title="Drag to resize (double-click to reset)" />
          <div className="sb-top">
            <span className="grow" />
            <IconButton icon={PanelLeft} title="Hide sidebar (⌘B)" onClick={toggleSidebar} />
          </div>
          <div className="sb-search">
            <button type="button" className="search-btn" data-testid="open-switcher" onClick={() => setSwitcher(true)}>
              <Ico as={Search} size={13} strokeWidth={2} />
              <span className="grow">Search worktrees</span>
              <Kbd>⌘P</Kbd>
            </button>
            <IconButton icon={Plus} title="New worktree (⌘N)" className="boxed" onClick={() => setCreateFor(selProject ?? config.projects[0] ?? null)} disabled={config.projects.length === 0} />
          </div>
          {needsCount > 0 && (
            <div className="sb-attn">
              <button type="button" data-testid="attention" onClick={jumpAttention}>
                <span className="dot needs-input" />
                <span className="grow">{needsCount} {needsCount === 1 ? 'needs' : 'need'} you</span>
                <Kbd>⌘J</Kbd>
              </button>
            </div>
          )}
          <div className="tree">
            {config.groups.length > 0 && (
              <div className="grp-section" data-testid="sb-groups">
                <div className="group-row grp-head"><span className="group-name">Feature groups</span></div>
                {config.groups.map((g) => {
                  const sum = summarizeGroup(g, terms, snap.pty, gitStatus, (pid, path) => !!worktrees[pid]?.some((w) => w.path === path))
                  return (
                    <div
                      key={g.id}
                      className={`grp-card ${activeTerm?.groupId === g.id ? 'active' : ''}`}
                      data-testid={`sb-group-${g.name}`}
                      data-status={sum.overall ?? ''}
                      title={`${g.name}\n${sum.line}\nClick to open (running sessions are shown, not restarted)`}
                      onClick={() => void openGroup(g)}
                    >
                      <div className="grp-line1">
                        <Ico as={Layers} size={13} className="grp-ico" />
                        <span className="grp-name">{g.name}</span>
                        {sum.overall ? <Dot status={sum.overall} /> : null}
                        {sum.dirty > 0 && <span className="git"><span className="dirty" title={`${sum.dirty} changed file(s) across the members`}>±{sum.dirty}</span></span>}
                      </div>
                      <div className="grp-line2" data-testid={`sb-group-line-${g.name}`}>{sum.line}</div>
                      <span className="row-actions">
                        <IconButton icon={Ellipsis} title="Group actions" size={14} testid="sb-group-more" onClick={(e) => popup(e, [
                          { label: 'Open group', icon: Layers, onClick: () => void openGroup(g) },
                          { label: 'Manage groups…', icon: Wrench, onClick: () => setGroupsOpen(true) },
                          { label: 'Edit group files', icon: FileText, testid: 'sb-group-edit-files', onClick: () => openGroupFiles(g, layoutRef.current.focus) },
                          { label: 'Open the group folder', icon: FolderOpen, onClick: () => void window.api.groupOpen(g.id, 'finder').catch(showError) }
                        ])} />
                      </span>
                    </div>
                  )
                })}
              </div>
            )}
            {config.projects.length === 0 && <div className="hint">No projects yet. Add a git repository to begin.</div>}
            {groupSections(config.projects).map((s) => {
              if (s.group === null) return renderProject(s.projects[0], false)
              const gk = groupKey(s.group)
              const collapsed = !!config.ui.collapsed[gk]
              const gs = aggregate(s.projects.map(projectStatus).filter((x): x is PtyStatus => !!x))
              return (
                <div key={gk} className="group">
                  <div className="group-row" data-group={s.group} onClick={() => setCollapsed(gk, !collapsed)}>
                    <Ico as={ChevronRight} size={11} strokeWidth={2.6} className={`chev ${collapsed ? '' : 'open'}`} />
                    <span className="group-name">{s.group}</span>
                    {collapsed && gs && <Dot status={gs} />}
                  </div>
                  {!collapsed && s.projects.map((p) => renderProject(p, true))}
                </div>
              )
            })}
          </div>
          <RunningStrip rows={runningRows} onStop={stopRunning} />
          <div className="sidebar-foot">
            <button type="button" className="foot-btn" data-testid="add-project" title="Add project" aria-label="Add project" onClick={() => void addProject()}>
              <Ico as={Plus} size={13} strokeWidth={2.2} /> <span className="lbl">Add project</span>
            </button>
            <span className="grow" />
            <IconButton icon={Bookmark} title="Workspaces: save and reopen this screen" testid="open-workspaces" onClick={() => setWorkspacesOpen(true)} />
            <span className="srv-btn">
              <IconButton icon={Server} title="Running servers: see and stop dev servers in every worktree" testid="open-servers" onClick={() => setServersOpen(true)} />
              {serverCount > 0 && <span className="srv-count" data-testid="servers-count">{serverCount}</span>}
            </span>
            <IconButton icon={Layers} title="Groups: one feature across several repos, with shared notes" testid="open-groups" onClick={() => setGroupsOpen(true)} />
            <IconButton icon={FolderTree} title="Create a .code-workspace with several worktrees" testid="open-workspace" onClick={() => setWorkspaceOpen(true)} />
            <IconButton icon={SettingsIcon} title="Settings (⌘,)" testid="open-settings" onClick={() => setSettingsOpen(true)} />
          </div>
        </aside>
      )}

      <main className="main">
        <div className="topbar">
          <div className="drag-fill" />
          {config.ui.sidebarHidden && <IconButton icon={PanelLeft} title="Show sidebar (⌘B)" onClick={toggleSidebar} />}
          {selProject && selWt ? (
            <div className="crumb" data-testid="crumb">
              <Ico as={FolderGit2} size={14} />
              <b>{selProject.name}</b>
              <Ico as={ChevronRight} size={12} className="crumb-sep" />
              <span>{selWt.branch ?? 'detached'}</span>
              {selStatus && <Dot status={selStatus} />}
            </div>
          ) : (
            <div className="crumb dim">No worktree selected</div>
          )}
          {activeGroup && activeMember && (
            <button type="button" className="code-btn group-btn" data-testid="group-menu" title="Group actions: build the brief, record what you implemented, tell or hand off to the other side" onClick={(e) => popup(e, groupMenu(activeGroup, activeMember))}>
              <Ico as={Layers} size={14} /> {activeGroup.name} · {activeMember.role} <Ico as={ChevronRight} size={11} strokeWidth={2.4} className="chev down" />
            </button>
          )}
          <div className="spacer" />
          {multi && (
            <>
              <IconButton icon={LayoutGrid} title="Tile all panes as an even grid" testid="tile-grid" onClick={() => updateLayout(tileGrid)} />
              <IconButton icon={Equal} title="Give every pane the same size" testid="equalize" onClick={() => updateLayout(equalize)} />
              <span className="sep" />
            </>
          )}
          <button
            type="button"
            className="code-btn"
            data-testid="vscode-menu"
            disabled={!selProject}
            title="Open in VS Code"
            onClick={(e) =>
              selProject &&
              selWt &&
              popup(e, [
                { label: 'Open this worktree', icon: Code, hint: '⇧⌘O', testid: 'vscode-worktree', onClick: () => void openEditor(selProject, selWt) },
                { label: 'Open whole project (all worktrees)', icon: FolderTree, testid: 'vscode-project', onClick: () => void openProjectEditor(selProject) },
                { sep: true },
                { label: 'Pick worktrees for a workspace…', icon: LayoutGrid, onClick: () => setWorkspaceOpen(true) }
              ])
            }
          >
            <Ico as={Code} size={14} /> VS Code <Ico as={ChevronRight} size={11} strokeWidth={2.4} className="chev down" />
          </button>
        </div>
        {tools?.filter((t) => !t.found && !toolsDismissed[t.id]).map((t) => (
          <div key={t.id} className="banner" data-testid="tool-banner" data-tool={t.id}>
            <span><b>{t.label} not found.</b> {t.advice}</span>
            <button onClick={() => setSettingsOpen(true)}>Settings</button>
            <button onClick={() => void recheckTools()}>Recheck</button>
            <IconButton icon={X} title="Dismiss" size={13} onClick={() => setToolsDismissed((d) => ({ ...d, [t.id]: true }))} />
          </div>
        ))}
        <div className={`termarea ${multi ? 'split' : ''} ${resizing ? 'resizing' : ''}`} data-split={multi} data-panes={paneIds.length} ref={areaRef}>
          {paneIds.map((pid) => {
            const pane = layout.panes[pid]
            const tabs = pane.tabs.map(termById).filter((t): t is Term => !!t)
            const mixed = new Set(tabs.map((t) => `${t.projectId}::${t.worktreePath}`)).size > 1
            return (
              <div key={pid} className="pane" style={frame(rects[pid])}>
                <PaneHead
                  paneId={pid}
                  tabs={tabs}
                  activeId={pane.active}
                  focused={layout.focus === pid}
                  multi={multi}
                  mixed={mixed}
                  snap={snap}
                  exits={exits}
                  wtLabel={wtLabel}
                  onActivate={focusTerm}
                  onClose={(id) => {
                    const t = termById(id)
                    const st = snap.pty[id]
                    if (t?.kind === 'claude' && (st === 'working' || st === 'needs-input') && !window.confirm(`"${t.title}" looks ${STATUS_LABEL[st]}. Close it and end the session?`)) return
                    closeTerm(id)
                  }}
                  onRename={renameTerm}
                  onNew={(k) => newInPane(pid, k)}
                  onDiff={() => { const c = contextOf(pid); if (c) openDiff(c.p, c.wt, pid); else setToast('Click a worktree in the sidebar first.') }}
                  onReply={() => { const c = contextOf(pid); if (c) openReply(c.p, c.wt, pid); else setToast('Click a worktree in the sidebar first.') }}
                  onFiles={() => { const c = contextOf(pid); if (c) openFiles(c.p, c.wt, pid); else setToast('Click a worktree in the sidebar first.') }}
                  onSplit={(dir) => splitPaneWith(pid, dir)}
                  onClosePane={() => updateLayout((l) => closePane(l, pid))}
                  onFocus={() => updateLayout((l) => focusPane(l, pid))}
                  onDragTab={(id) => setDrag({ kind: 'term', id })}
                  onDragEnd={endDrag}
                  onMoveTab={(id, index) => { endDrag(); updateLayout((l) => collapseEmpty(moveTab(l, id, pid, index))) }}
                  popup={popup}
                />
                {tabs.length === 0 && (
                  <div className="pane-empty" data-testid="pane-empty">
                    <img src={fanoutMark} alt="" width={34} className="pane-empty-mark" />
                    <span>{config.projects.length === 0 ? 'Add a project, then click a worktree to start Claude.' : 'Click a worktree, or drop a tab or worktree here.'}</span>
                    <span className="row">
                      <button type="button" onClick={() => newInPane(pid, 'claude')}><Ico as={Sparkles} size={13} /> New Claude session</button>
                      <button type="button" onClick={() => newInPane(pid, 'shell')}><Ico as={SquareTerminal} size={13} /> New shell</button>
                    </span>
                  </div>
                )}
              </div>
            )
          })}
          {terms.map((t) => {
            const pid = termPane(t.id)
            const visible = !!pid && layout.panes[pid].active === t.id
            if (t.kind === 'gfiles' && t.groupId)
              return <GroupFilesView key={t.id} groupId={t.groupId} visible={visible} rect={pid ? body(rects[pid]) : {}} onFocusPane={() => focusTerm(t.id)} onError={showError} onDirtyChange={(d) => { if (d) dirtyGfiles.current.add(t.id); else dirtyGfiles.current.delete(t.id) }} />
            if (t.kind === 'files')
              return <FilesView key={t.id} projectId={t.projectId} worktreePath={t.worktreePath} visible={visible} rect={pid ? body(rects[pid]) : {}} onFocusPane={() => focusTerm(t.id)} onError={showError} reveal={filesReveal[t.id]} onDirtyChange={(d) => { if (d) dirtyGfiles.current.add(t.id); else dirtyGfiles.current.delete(t.id) }} />
            if (t.kind === 'reply')
              return (
                <ReplyView
                  key={t.id}
                  projectId={t.projectId}
                  worktreePath={t.worktreePath}
                  visible={visible}
                  rect={pid ? body(rects[pid]) : {}}
                  onFocusPane={() => focusTerm(t.id)}
                  onError={showError}
                />
              )
            if (t.kind === 'diff')
              return (
                <ChangesView
                  key={t.id}
                  projectId={t.projectId}
                  worktreePath={t.worktreePath}
                  visible={visible}
                  rect={pid ? body(rects[pid]) : {}}
                  onFocusPane={() => focusTerm(t.id)}
                  onError={showError}
                  onReveal={(path) => revealInTree(t.id, t.projectId, t.worktreePath, path)}
                  fontFamily={config.settings.fontFamily}
                  fontSize={Math.max(11, config.settings.fontSize - 1)}
                />
              )
            return (
              <TerminalView
                key={t.id}
                ptyId={t.id}
                projectId={t.projectId}
                worktreePath={t.worktreePath}
                onError={showError}
                visible={visible}
                rect={pid ? body(rects[pid]) : {}}
                layoutKey={`${pid}:${paneIds.length}`}
                focused={t.id === activeId}
                onFocusPane={() => focusTerm(t.id)}
                scrollback={config.settings.scrollback}
                fontSize={config.settings.fontSize}
                cursorBlink={config.settings.cursorBlink}
                copyClean={config.settings.copyClean}
                fontFamily={config.settings.fontFamily}
                lineHeightPct={config.settings.lineHeightPct}
                letterSpacing={config.settings.letterSpacing}
                terminalTheme={config.settings.terminalTheme}
                appTheme={config.settings.appTheme}
                readingWidthCols={config.settings.readingWidthCols}
                minimumContrastRatio={config.settings.minimumContrastRatio}
                markdownStyling={config.settings.markdownStyling && t.kind === 'claude'}
                promptEdit={t.kind === 'claude'}
                terminalKeys={config.settings.terminalKeys}
              />
            )
          })}
          {paneIds.map((pid) => {
            const t = termById(layout.panes[pid].active ?? '')
            if (!t || t.kind !== 'claude' || exits[t.id] === undefined) return null
            return (
              <div key={`end-${pid}`} className="pane-overlay" style={frame(rects[pid])}>
                <div className="ended" data-testid="session-ended">
                  <span>Session ended (exit code {exits[t.id]})</span>
                  <button className="primary" onClick={() => void respawn(t, t.launch)}>Restart</button>
                  <button onClick={() => void respawn(t, { mode: 'continue' })} title="claude --continue">Resume last</button>
                  <button onClick={() => closeTerm(t.id)}>Close tab</button>
                </div>
              </div>
            )
          })}
          {dividers.map((d) => (
            <div
              key={d.id}
              className={`divider ${d.dir}`}
              data-testid="divider"
              data-dir={d.dir}
              style={d.dir === 'row' ? { left: pct(d.box.x + d.box.w * d.ratio), top: pct(d.box.y), height: pct(d.box.h) } : { top: pct(d.box.y + d.box.h * d.ratio), left: pct(d.box.x), width: pct(d.box.w) }}
              onMouseDown={(e) => startResize(e, d)}
              onDoubleClick={() => updateLayout(equalize)}
              title="Drag to resize · double-click to equalize"
            />
          ))}
          {resizing && <div className="drag-shield" />}
          {drag &&
            paneIds.map((pid) => (
              <div
                key={`drop-${pid}`}
                className="drop-layer"
                style={body(rects[pid])}
                onDragOver={(e) => {
                  if (!e.dataTransfer.types.includes(DRAG_MIME)) return
                  e.preventDefault()
                  e.dataTransfer.dropEffect = 'move'
                  const zone = zoneAt(e)
                  setDropHint((h) => (h?.paneId === pid && h.zone === zone ? h : { paneId: pid, zone }))
                }}
                onDragLeave={() => setDropHint((h) => (h?.paneId === pid ? null : h))}
                onDrop={(e) => {
                  e.preventDefault()
                  const zone = zoneAt(e)
                  const d = drag
                  endDrag()
                  if (d) void dropOn(pid, zone, d)
                }}
              >
                {dropHint?.paneId === pid && <div className={`drop-hint ${dropHint.zone}`} />}
              </div>
            ))}
        </div>
        <div className="statusbar">
          {selProject && selWt ? (
            <>
              <span className="sb-proj">{selProject.name}</span>
              <span>branch: {selWt.branch ?? 'detached'}</span>
              {selGit && <span data-testid="git-summary">{selGit.dirty} changed{selGit.upstream ? ` · ↑${selGit.ahead} ↓${selGit.behind}` : ' · no upstream'}</span>}
              {usage && (
                <button type="button" className={`ctx ${usage.contextTokens / usage.windowTokens > 0.85 ? 'ctx-hot' : usage.contextTokens / usage.windowTokens > 0.6 ? 'ctx-warm' : ''}`} data-testid="ctx-chip" onClick={() => setContextFor({ projectId: selProject.id, path: selWt.path, sessionId: usage.sessionId })} title={`Click for the full /context breakdown\nContext of the newest Claude session here (${usage.model})\ninput ${fmtTok(usage.inputTokens)} · cache read ${fmtTok(usage.cacheReadTokens)} · cache write ${fmtTok(usage.cacheCreationTokens)} · output ${fmtTok(usage.outputTokens)}\nWindow is an estimate (${fmtTok(usage.windowTokens)}).`}>
                  ctx {fmtTok(usage.contextTokens)} / {fmtTok(usage.windowTokens)} · {Math.round((usage.contextTokens / usage.windowTokens) * 100)}%
                </button>
              )}
              {selStatus && <span className={`st st-${selStatus}`} data-testid="wt-status">{STATUS_LABEL[selStatus]}</span>}
              {(servers[selProject.id]?.[selWt.path] ?? []).length > 0 && (
                <span className="srv-status" data-testid="srv-summary">
                  ⚡
                  {(servers[selProject.id]?.[selWt.path] ?? []).map((s) => (
                    <button key={`${s.pid}:${s.port}`} type="button" className="srv-link" data-testid={`srv-open-${s.port}`} title={`${s.command} (pid ${s.pid}): open http://localhost:${s.port}`} onClick={() => void window.api.serverOpen(selProject.id, selWt.path, s.port).catch(showError)}>
                      :{s.port}
                    </button>
                  ))}
                </span>
              )}
              <span className="path">{selWt.path}</span>
              <span className="sb-count">{terms.length} open · {paneIds.length} pane{paneIds.length === 1 ? '' : 's'}</span>
            </>
          ) : (
            <span>No worktree selected</span>
          )}
        </div>
      </main>

      <Tooltip />
      {menu && <PopMenu menu={menu} onClose={() => setMenu(null)} />}
      {switcher && (
        <QuickSwitcher
          config={config}
          worktrees={worktrees}
          snap={snap}
          gitStatus={gitStatus}
          onClose={closeSwitcher}
          onPick={(p, wt) => {
            closeSwitcher()
            void openTerminal(p, wt, 'claude')
          }}
        />
      )}
      {renameFor && (
        <RenameDialog
          req={renameFor}
          onClose={() => setRenameFor(null)}
        />
      )}
      {groupFor && (
        <GroupDialog
          project={groupFor}
          groups={[...new Set(config.projects.map((p) => p.group?.trim()).filter((g): g is string => !!g))]}
          onClose={() => setGroupFor(null)}
          onSave={async (g) => {
            const p = groupFor
            setGroupFor(null)
            try {
              await window.api.setGroup(p.id, g)
              const { config: c } = await window.api.getConfig()
              setConfig({ ...c })
            } catch (e) {
              showError(e)
            }
          }}
        />
      )}
      {createFor && (
        <CreateDialog
          project={config.projects.find((x) => x.id === createFor.id) ?? createFor}
          onClose={() => setCreateFor(null)}
          onCreated={async (res, runPostCreate) => {
            const p = config.projects.find((x) => x.id === createFor.id) ?? createFor
            setCreateFor(null)
            if (res.envWarning) setToast(res.envWarning)
            else if (res.envCopied.length) setToast(`Copied ${res.envCopied.length}${res.copyTruncated ? '+' : ''} file(s) from the main checkout${res.copyTruncated ? ' (stopped at the size limit)' : ''}`)
            const wts = await window.api.listWorktrees(p.id)
            setWorktrees((w) => ({ ...w, [p.id]: wts }))
            void refreshGit(p.id)
            const wt = wts.find((w) => w.path === res.path)
            if (!wt) return
            await openTerminal(p, wt, 'claude')
            if (runPostCreate && p.postCreateCommand) await openPostCreate(p, wt) // shown in the dialog beforehand; runs only for this new worktree
          }}
        />
      )}
      {setupFor && (
        <ProjectSetupDialog
          project={config.projects.find((x) => x.id === setupFor.id) ?? setupFor}
          onClose={() => setSetupFor(null)}
          onSave={async (cmd, copyEnv, copyPaths) => {
            const p = setupFor
            try {
              await window.api.setProjectSetup(p.id, { postCreateCommand: cmd, copyEnv, copyPaths })
              const { config: c } = await window.api.getConfig()
              setConfig({ ...c })
              setSetupFor(null)
            } catch (e) {
              showError(e)
            }
          }}
        />
      )}
      {settingsOpen && (
        <SettingsDialog
          settings={config.settings}
          tools={tools}
          onRecheck={recheckTools}
          onClose={() => setSettingsOpen(false)}
          onSaved={(st) => {
            const next = { ...(configRef.current ?? config), settings: st }
            configRef.current = next
            setConfig(next)
          }}
        />
      )}
      {removeFor && (
        <RemoveDialog
          project={removeFor.p}
          wt={removeFor.wt}
          liveTerminals={terms.filter((t) => t.projectId === removeFor.p.id && t.worktreePath === removeFor.wt.path)}
          onClose={() => setRemoveFor(null)}
          onRemoved={(warning) => {
            const { p, wt } = removeFor
            terms.filter((t) => t.projectId === p.id && t.worktreePath === wt.path).forEach((t) => closeTerm(t.id))
            setRemoveFor(null)
            if (warning) setToast(warning)
            void refreshProject(p)
          }}
        />
      )}
      {hooksFor && <HooksDialog project={hooksFor} onClose={() => setHooksFor(null)} />}
      {groupsOpen && <GroupsDialog config={config} worktrees={worktrees} onClose={() => setGroupsOpen(false)} onChanged={reloadConfig} onWorktreesCreated={(ids) => config.projects.filter((p) => ids.includes(p.id)).forEach((p) => void refreshProject(p))} onError={showError} onOpenGroup={(g) => { setGroupsOpen(false); void openGroup(g) }} />}
      {promptFor && (
        <GroupPromptDialog
          req={promptFor}
          status={promptFor.termId ? snap.pty[promptFor.termId] : undefined}
          onClose={() => setPromptFor(null)}
          onOpenGroup={() => { const g = promptFor.group; setPromptFor(null); void openGroup(g) }}
          onInsert={(text) => {
            const id = promptFor.termId
            setPromptFor(null)
            if (!id) return
            window.api.pty.write(id, text) // typed into the input box only: no Enter, the user reviews and sends it
            focusTerm(id)
          }}
        />
      )}
      {contextFor && <ContextDialog projectId={contextFor.projectId} worktreePath={contextFor.path} sessionId={contextFor.sessionId} onClose={() => setContextFor(null)} />}
      {workspacesOpen && (
        <WorkspacesDialog
          workspaces={config.workspaces}
          openTabs={terms.length}
          onSave={saveWorkspace}
          onOpen={openWorkspace}
          onDelete={async (id) => { await window.api.deleteWorkspace(id); await reloadConfig() }}
          onClose={() => setWorkspacesOpen(false)}
        />
      )}
      {serversOpen && (
        <ServersDialog
          config={config}
          worktrees={worktrees}
          onClose={() => setServersOpen(false)}
          onChanged={() => config.projects.forEach((p) => void refreshGit(p.id))}
        />
      )}
      {workspaceOpen && (
        <WorkspaceDialog
          config={config}
          worktrees={worktrees}
          preselect={[sel, ...paneIds.map((pid) => termById(layout.panes[pid].active ?? '')).filter((t): t is Term => !!t).map((t) => ({ projectId: t.projectId, path: t.worktreePath }))].filter((x): x is Sel => !!x)}
          onClose={() => setWorkspaceOpen(false)}
        />
      )}
      {toast && (
        <div className="toast" onClick={() => setToast(null)}>
          <pre>{toast}</pre>
          <span>click to dismiss</span>
        </div>
      )}
    </div>
  )
}
