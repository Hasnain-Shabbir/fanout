import type { Space } from '@shared/spaces'
import type { ToolStatus } from '@shared/tools'
import { withChatStatus } from '../../lib/chatStatus'
import type { Config, Project, ServerInfo, SessionMeta, SessionUsage, StatusSnapshot, Worktree, WorktreeGitStatus, PtyStatus } from '@shared/types'
import { useCallback, useEffect, useRef, useState, useMemo } from 'react'
import type { MenuState } from '../../components/ui/primitives'
import type { PromptReq } from '../../features/groups/GroupPromptDialog'
import { focusedTerm, initialLayout } from '../../lib/panes'
import type { Layout } from '../../lib/panes'
import { EMPTY_SNAP, errMsg } from '../helpers'
import type { Drag, RenameReq, Sel, SideView, Term, Zone } from '../types'
import { useScreens } from './useScreens'

export function useAppState() {
  const [config, setConfig] = useState<Config | null>(null)
  const [worktrees, setWorktrees] = useState<Record<string, Worktree[]>>({})
  const [gitStatus, setGitStatus] = useState<Record<string, Record<string, WorktreeGitStatus>>>({})
  const [servers, setServers] = useState<Record<string, Record<string, ServerInfo[]>>>({}) // project -> worktree path -> listening servers
  const [ptySnap, setSnap] = useState<StatusSnapshot>(EMPTY_SNAP)
  const [chatStatus, setChatStatus] = useState<Record<string, PtyStatus>>({})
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
  const [sideView, setSideView] = useState<SideView>('projects')
  const [searchFocus, setSearchFocus] = useState(0)
  const [activeFile, setActiveFile] = useState<Record<string, string | null>>({}) // files tab id -> file shown in its editor
  const [saveTick, setSaveTick] = useState(0)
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
  const [goToFile, setGoToFile] = useState(false)
  const [exits, setExits] = useState<Record<string, number>>({}) // pty id -> exit code (kept apart from terms: a fast-failing claude can exit before its tab is added)
  const [sessions, setSessions] = useState<Record<string, SessionMeta[]>>({}) // worktree key -> sessions
  const [sessionErr, setSessionErr] = useState<Record<string, string>>({})
  const [sessionsOpen, setSessionsOpen] = useState<Record<string, boolean>>({})
  const [wtClosed, setWtClosed] = useState<Record<string, boolean>>({}) // worktree key -> its open sessions are folded away in the tree
  const [hooksFor, setHooksFor] = useState<Project | null>(null)
  const [workspaceOpen, setWorkspaceOpen] = useState(false)
  const [cleanupOpen, setCleanupOpen] = useState(false)
  const [serversOpen, setServersOpen] = useState(false)
  const [workspacesOpen, setWorkspacesOpen] = useState(false)
  const [contextFor, setContextFor] = useState<{ projectId: string; path: string; sessionId: string } | null>(null)
  const [usage, setUsage] = useState<SessionUsage | null>(null)
  const [menu, setMenu] = useState<MenuState | null>(null)
  const [review, setReview] = useState<Sel | null>(null) // the worktree under focused review
  const [drag, setDrag] = useState<Drag | null>(null)
  const [dropHint, setDropHint] = useState<{ paneId: string; zone: Zone } | null>(null)
  const [resizing, setResizing] = useState(false)
  const snap = useMemo(() => withChatStatus(ptySnap, chatStatus, terms), [ptySnap, chatStatus, terms])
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

  const screens = useScreens({ configRef, setConfig, layoutRef, setLayout, termsRef })
  const [spaceFor, setSpaceFor] = useState<Space | 'new' | null>(null)

  // The "current" worktree is simply the one that owns the terminal shown in the focused pane: one source of truth, so
  // "new session" can never land in a different project than the one you are looking at.
  const activeId = focusedTerm(layout)
  const activeTerm = terms.find((t) => t.id === activeId)
  const sel: Sel | null = activeTerm ? { projectId: activeTerm.projectId, path: activeTerm.worktreePath } : null

  return { review, setReview, ...screens, spaceFor, setSpaceFor, sideView, setSideView, searchFocus, setSearchFocus, activeFile, setActiveFile, saveTick, setSaveTick, config, setConfig, worktrees, setWorktrees, gitStatus, setGitStatus, servers, setServers, snap, setSnap, setChatStatus, terms, setTerms, layout, setLayout, toast, setToast, sidebarW, setSidebarW, startSidebarResize, createFor, setCreateFor, removeFor, setRemoveFor, groupFor, setGroupFor, renameFor, setRenameFor, groupsOpen, setGroupsOpen, promptFor, setPromptFor, setupFor, setSetupFor, settingsOpen, setSettingsOpen, tools, setTools, toolsDismissed, setToolsDismissed, switcher, setSwitcher, goToFile, setGoToFile, exits, setExits, sessions, setSessions, sessionErr, setSessionErr, sessionsOpen, setSessionsOpen, wtClosed, setWtClosed, hooksFor, setHooksFor, workspaceOpen, setWorkspaceOpen, serversOpen, setServersOpen, cleanupOpen, setCleanupOpen, workspacesOpen, setWorkspacesOpen, contextFor, setContextFor, usage, setUsage, menu, setMenu, drag, setDrag, dropHint, setDropHint, resizing, setResizing, termsRef, layoutRef, configRef, worktreesRef, snapRef, sessionsOpenRef, areaRef, bindingsRef, showError, updateLayout, activeId, activeTerm, sel }
}

export type M1 = ReturnType<typeof useAppState>
