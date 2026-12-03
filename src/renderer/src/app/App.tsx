import { Tooltip } from '../components/ui/Tooltip'
import fanoutMark from '../assets/brand/symbol-accent.svg'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import {
  ArrowLeft,
  Bell,
  BellOff,
  ChevronDown,
  ChevronRight,
  Code,
  Columns2,
  Ellipsis,
  Folder,
  FolderGit2,
  FolderOpen,
  FolderTree,
  GitBranch,
  GripVertical,
  History,
  LayoutGrid,
  PanelLeft,
  Pencil,
  Plus,
  RefreshCw,
  Rows2,
  Search,
  Settings as SettingsIcon,
  SquareTerminal,
  Sparkles,
  Tags,
  Trash2,
  Webhook,
  Wrench,
  X,
  Equal,
  ExternalLink,
  Globe,
  GitCompare,
  Layers,
  Server,
  Bookmark,
  FileText,
  BookOpenText,
  Square
} from 'lucide-react'
import type { AddWorktreeResult, BranchInfo, Config, Group, SavedWorkspace, GroupMember, HooksApplyResult, HooksMode, HooksPreview, Project, WorkspacePreview, PtyStatus, SessionLaunch, ServerInfo, SessionMeta, SessionUsage, Settings, StatusSnapshot, Worktree, WorktreeGitStatus } from '@shared/types'
import { CONTRAST_RATIO, NUMBER_LIMITS, READING_WIDTH, sanitizeSettings, validatePostCreateCommand } from '@shared/settingsValidation'
import type { ToolStatus } from '@shared/tools'
import { aggregate } from '@shared/statusRank'
import { TerminalView } from '../features/terminal/TerminalView'
import { ChangesView } from '../features/diff/ChangesView'
import { ReplyView } from '../features/reply/ReplyView'
import { FilesView } from '../features/files/FilesView'
import { GroupFilesView } from '../features/groups/GroupFilesView'
import { BranchSelect } from '../features/worktrees/BranchSelect'
import { GroupsDialog } from '../features/groups/GroupsDialog'
import { GroupPromptDialog, type PromptReq } from '../features/groups/GroupPromptDialog'
import { summarizeGroup } from '../lib/groupStatus'
import { ServersDialog } from '../features/servers/ServersDialog'
import { WorkspacesDialog } from '../features/workspaces/WorkspacesDialog'
import { ContextDialog } from '../features/terminal/ContextDialog'
import { fmtTok } from '../lib/format'
import { restoreLayout, snapshotWorkspace } from '../lib/workspaces'
import { Ico, IconButton, Kbd, PopMenu, StatusMark, menuAt, tintFor, type MenuItem, type MenuState } from '../components/ui/primitives'
import { fuzzyRank } from '../lib/fuzzy'
import { keyToAction } from '../lib/shortcuts'
import { timeAgo } from '../lib/time'
import { MAX_PANES, activateTerm, addTab, closePane, collapseEmpty, computeLayout, equalize, focusPane, focusedTerm, initialLayout, moveTab, neighborPane, newSwipe, stepTab, swipeStep, paneCount, paneOfTerm, ratioFromPointer, removeTerm, replaceTerm, setRatio, splitPane, tileGrid, leaves, type Dir, type Divider, type Layout, type Rect } from '../lib/panes'
import { APP_THEMES, type AppThemeId } from '@shared/appThemes'
import { TERMINAL_THEMES, type TerminalThemeId } from '@shared/terminalThemes'
import { applyAppTheme } from '../lib/theme'
import { DEFAULT_COPY_PATHS, validateCopyPatterns } from '@shared/copyPaths'
import { APP_ACTIONS, comboFromEvent, decodeSend, effectiveBindings, encodeSend, isModifierOnly } from '@shared/keybindings'
import { sessionLabel, worktreeLabel } from '../lib/names'
import { cycleIndex, groupKey, groupSections, isProjectVisible, visibleWorktrees } from '../lib/tree'

interface Term {
  id: string
  projectId: string
  worktreePath: string
  /** 'diff' and 'reply' tabs have no pty: a read-only diff (ChangesView) / markdown view of the latest Claude reply (ReplyView). */
  kind: 'claude' | 'shell' | 'diff' | 'reply' | 'files' | 'gfiles'
  title: string
  /** Set for a Claude session started as a member of a group (its folder and role pointer were passed at launch). */
  groupId?: string
  /** Explicit launch (new/continue/resume). Undefined = plain worktree click (honors autoStartClaude). Used by Restart. */
  launch?: SessionLaunch
  /** Claude tabs: the conversation id this tab started under (`--session-id`) or resumed; lets a saved workspace resume it. */
  sessionId?: string
}

/** A pending rename: the dialog shows `initial`, `save` gets the trimmed text (null = reset, only when not `required`). */
interface RenameReq {
  title: string
  initial: string
  required: boolean
  placeholder?: string
  save: (v: string | null) => Promise<void>
}

interface Sel {
  projectId: string
  path: string
}

/** What is being dragged onto a pane: an open tab/session, or a worktree (opens its Claude there). */
type Drag = { kind: 'term'; id: string } | { kind: 'wt'; projectId: string; path: string }
type Zone = 'center' | 'left' | 'right' | 'top' | 'bottom'
const DRAG_MIME = 'application/x-fanout'

const keyOf = (s: Sel) => `${s.projectId}::${s.path}`

const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e))
const STATUS_LABEL: Record<PtyStatus, string> = { working: 'working', 'needs-input': 'needs input', idle: 'idle', exited: 'exited' }
const shortTitle = (t: string, n = 22) => (t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t)
const EMPTY_SNAP: StatusSnapshot = { pty: {}, worktree: {} }
const Dot = StatusMark
/** Pane header width below which the secondary actions move into a ⋯ menu. */
const COMPACT_PANE_PX = 480
const kindIcon = (k: Term['kind']) => (k === 'shell' ? SquareTerminal : k === 'diff' ? GitCompare : k === 'reply' ? BookOpenText : k === 'files' ? FolderTree : k === 'gfiles' ? FileText : Sparkles)
const KIND_LABEL = { claude: 'Claude session', shell: 'Shell', diff: 'Changes (diff)', reply: 'Latest reply (markdown)', files: 'Files', gfiles: 'Group files' } as const

/** Height of a pane's tab strip. Terminals sit below it (CSS calc), so panes can be any size. */
const HEAD = 36
const pct = (v: number) => `${+(v * 100).toFixed(3)}%`
const frame = (r: Rect): CSSProperties => ({ left: pct(r.x), top: pct(r.y), width: pct(r.w), height: pct(r.h) })
const body = (r: Rect): CSSProperties => ({ left: pct(r.x), top: `calc(${pct(r.y)} + ${HEAD}px)`, width: pct(r.w), height: `calc(${pct(r.h)} - ${HEAD}px)` })

/** Listening dev servers of a worktree, as ONE compact pill (the port itself when there is a single server, otherwise a count)
 * so a busy worktree never crowds the row. Informational (the row's hover actions overlay that area): open/stop live in the
 * Running strip, the status bar and the worktree menu. Fixed height: never grows the row. */
function ServerBadges({ list }: { list?: ServerInfo[] }) {
  if (!list || list.length === 0) return null
  const one = list.length === 1 ? list[0] : null
  return (
    <span className="srv" data-testid="srv-badges">
      <span
        className="srv-pill"
        data-port={one?.port}
        data-count={list.length}
        title={list.map((s) => `${s.command} (pid ${s.pid}) listening on :${s.port}`).join('\n')}
      >
        {one ? `:${one.port}` : `● ${list.length}`}
      </span>
    </span>
  )
}

interface RunningRow {
  projectId: string
  path: string
  label: string
  server: ServerInfo
}

/** Sidebar strip with every running dev server and its worktree, each with a Stop button. Reads the servers the git poll
 * already collected (no timer, no extra scan). Stop goes through the same checked `servers:stop` as the menu. */
function RunningStrip({ rows, onStop }: { rows: RunningRow[]; onStop: (r: RunningRow) => void }) {
  const [open, setOpen] = useState(true)
  if (rows.length === 0) return null
  return (
    <div className="run-strip" data-testid="running-strip">
      <button type="button" className="run-head" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <Ico as={open ? ChevronDown : ChevronRight} size={12} />
        <span>Running ({rows.length})</span>
      </button>
      {open && (
        <div className="run-list">
          {rows.map((r) => (
            <div key={`${r.projectId}:${r.path}:${r.server.pid}:${r.server.port}`} className="run-row" data-port={r.server.port}>
              <span className="run-port">:{r.server.port}</span>
              <span className="run-where" title={`${r.server.command} · ${r.label}`}>{r.label}</span>
              <button type="button" className="run-stop" title={`Stop ${r.server.command} (:${r.server.port})`} aria-label={`Stop ${r.server.command} on port ${r.server.port}`} data-testid={`run-stop-${r.server.port}`} onClick={() => onStop(r)}>
                <Ico as={Square} size={11} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function GitBadges({ g }: { g?: WorktreeGitStatus }) {
  if (!g) return null
  return (
    <span className="git">
      {g.dirty > 0 && <span className="dirty" title={`${g.dirty} changed file(s)`}>±{g.dirty}</span>}
      {g.ahead > 0 && <span title={`${g.ahead} ahead of ${g.upstream ?? 'upstream'}`}>↑{g.ahead}</span>}
      {g.behind > 0 && <span title={`${g.behind} behind ${g.upstream ?? 'upstream'}`}>↓{g.behind}</span>}
    </span>
  )
}

/** One pane's strip: a horizontally scrollable row of tabs (Claude sessions and shells) plus the pane's own actions. */
function PaneHead({ paneId, tabs, activeId, focused, multi, mixed, snap, exits, wtLabel, onActivate, onClose, onRename, onNew, onDiff, onReply, onFiles, onSplit, onClosePane, onFocus, onDragTab, onDragEnd, onMoveTab, popup }: {
  paneId: string
  tabs: Term[]
  activeId: string | undefined
  focused: boolean
  multi: boolean
  mixed: boolean
  snap: StatusSnapshot
  exits: Record<string, number>
  wtLabel: (t: Term) => string
  onActivate: (id: string) => void
  onClose: (id: string) => void
  onRename: (id: string) => void
  onNew: (kind: 'claude' | 'shell') => void
  onDiff: () => void
  onReply: () => void
  onFiles: () => void
  onSplit: (dir: Dir) => void
  onClosePane: () => void
  onFocus: () => void
  onDragTab: (id: string) => void
  onDragEnd: () => void
  onMoveTab: (termId: string, index: number) => void
  popup: (e: React.MouseEvent<HTMLElement>, items: MenuItem[]) => void
}) {
  const strip = useRef<HTMLDivElement>(null)
  // A narrow pane (split windows, half-screen) keeps only New Claude, a ⋯ menu and Close, so the tabs keep their room.
  const headRef = useRef<HTMLDivElement>(null)
  const [compact, setCompact] = useState(false)
  useLayoutEffect(() => {
    const el = headRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setCompact(el.clientWidth < COMPACT_PANE_PX))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  // Where a dragged tab would land: before/after the tab under the pointer.
  const [slot, setSlot] = useState<{ index: number; id: string; after: boolean } | null>(null)
  const dragged = (e: React.DragEvent) => {
    const id = e.dataTransfer.getData(DRAG_MIME)
    return id && !id.startsWith('wt:') ? id : null
  }
  const dropAt = (e: React.DragEvent, index: number) => {
    const id = dragged(e)
    setSlot(null)
    if (!id) return
    e.preventDefault()
    e.stopPropagation()
    onMoveTab(id, index)
  }
  useEffect(() => {
    strip.current?.querySelector('.tab.active')?.scrollIntoView({ inline: 'nearest', block: 'nearest' })
  }, [activeId, tabs.length])
  return (
    <div ref={headRef} className={`pane-head ${focused && multi ? 'cur' : ''} ${compact ? 'compact' : ''}`} data-testid="pane-head" data-pane={paneId} data-current={focused} onMouseDown={onFocus}>
      <div
        className="tabs"
        ref={strip}
        onDragOver={(e) => { if (e.dataTransfer.types.includes(DRAG_MIME)) { e.preventDefault(); e.dataTransfer.dropEffect = 'move' } }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setSlot(null) }}
        onDrop={(e) => dropAt(e, tabs.length)}
        onWheel={(e) => {
          if (e.deltaX === 0 && strip.current) strip.current.scrollLeft += e.deltaY
        }}
      >
        {tabs.map((t, ti) => {
          const ts = snap.pty[t.id]
          const isActive = t.id === activeId
          return (
            <div
              key={t.id}
              className={`tab ${t.kind} ${isActive ? 'active' : ''} ${slot?.id === t.id ? (slot.after ? 'drop-after' : 'drop-before') : ''}`}
              data-kind={t.kind}
              data-ended={exits[t.id] !== undefined}
              title={`${wtLabel(t)} · ${KIND_LABEL[t.kind]}`}
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData(DRAG_MIME, t.id)
                e.dataTransfer.effectAllowed = 'move'
                onDragTab(t.id)
              }}
              onDragEnd={() => { setSlot(null); onDragEnd() }}
              onDragOver={(e) => {
                if (!e.dataTransfer.types.includes(DRAG_MIME)) return
                e.preventDefault()
                e.stopPropagation()
                const r = e.currentTarget.getBoundingClientRect()
                const after = e.clientX > r.left + r.width / 2
                setSlot((s) => (s?.id === t.id && s.after === after ? s : { index: after ? ti + 1 : ti, id: t.id, after }))
              }}
              onDrop={(e) => {
                const r = e.currentTarget.getBoundingClientRect()
                dropAt(e, e.clientX > r.left + r.width / 2 ? ti + 1 : ti)
              }}
              onMouseDown={(e) => e.button === 1 && e.preventDefault()}
              onAuxClick={(e) => e.button === 1 && onClose(t.id)}
              onClick={() => onActivate(t.id)}
              onDoubleClick={() => onRename(t.id)}
            >
              <Ico as={kindIcon(t.kind)} size={13} filled={isActive} className="tab-ico" />
              {ts && <Dot status={ts} />}
              {mixed && <span className="tab-wt">{wtLabel(t)}</span>}
              <span className="tab-title">{t.title}</span>
              {snap.hooked?.[t.id] && <span className="hk" title="Status from Claude Code hooks (not output heuristics)" data-testid="hooked">●</span>}
              <button type="button" className="tab-x" title="Close tab" aria-label="Close tab" onClick={(e) => { e.stopPropagation(); onClose(t.id) }}>
                <Ico as={X} size={12} strokeWidth={2.2} />
              </button>
            </div>
          )
        })}
      </div>
      <div className="pane-actions">
        <IconButton icon={Sparkles} title="New Claude session in this pane (⇧⌘T)" testid="new-claude" onClick={() => onNew('claude')} />
        {compact ? (
          <IconButton
            icon={Ellipsis}
            title="More: shell, changes, reply, files, split"
            testid="pane-more"
            onClick={(e) => popup(e, [
              { label: 'New shell', icon: SquareTerminal, hint: '⌘T', testid: 'pm-shell', onClick: () => onNew('shell') },
              { label: 'View changes', icon: GitCompare, hint: '⇧⌘D', testid: 'pm-diff', onClick: onDiff },
              { label: 'Latest reply', icon: BookOpenText, testid: 'pm-reply', onClick: onReply },
              { label: 'Files', icon: FolderTree, testid: 'pm-files', onClick: onFiles },
              { sep: true },
              { label: 'Split right', icon: Columns2, hint: '⌘\\', testid: 'pm-split-right', onClick: () => onSplit('row') },
              { label: 'Split down', icon: Rows2, hint: '⇧⌘\\', testid: 'pm-split-down', onClick: () => onSplit('col') }
            ])}
          />
        ) : (
          <>
        <IconButton icon={SquareTerminal} title="New shell in this pane (⌘T)" testid="new-shell" onClick={() => onNew('shell')} />
        <IconButton icon={GitCompare} title="View this worktree's changes (⇧⌘D)" testid="open-diff" onClick={onDiff} />
        <IconButton icon={BookOpenText} title="Read the latest Claude reply as formatted text" testid="open-reply" onClick={onReply} />
        <IconButton icon={FolderTree} title="Browse the files of this worktree" testid="open-files" onClick={onFiles} />
        <span className="sep" />
        <IconButton icon={Columns2} title="Split right (⌘\)" testid="split-right" onClick={() => onSplit('row')} />
        <IconButton icon={Rows2} title="Split down (⇧⌘\)" testid="split-down" onClick={() => onSplit('col')} />
          </>
        )}
        {multi && <IconButton icon={X} title="Close pane (its tabs move to the neighbour; nothing is killed)" testid="pane-close" onClick={onClosePane} />}
      </div>
    </div>
  )
}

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

function QuickSwitcher({ config, worktrees, snap, gitStatus, onClose, onPick }: {
  config: Config
  worktrees: Record<string, Worktree[]>
  snap: StatusSnapshot
  gitStatus: Record<string, Record<string, WorktreeGitStatus>>
  onClose: () => void
  onPick: (p: Project, wt: Worktree) => void
}) {
  const [q, setQ] = useState('')
  const [idx, setIdx] = useState(0)
  const items = useMemo(() => {
    const all = config.projects.flatMap((p) => (worktrees[p.id] ?? []).map((wt) => ({ p, wt, text: `${p.name} / ${worktreeLabel(p, wt)}${p.worktreeNames?.[wt.path] && wt.branch ? ` (${wt.branch})` : ''}` })))
    // Empty query: things that need you first.
    const rank = (i: (typeof all)[number]) => (snap.worktree[keyOf({ projectId: i.p.id, path: i.wt.path })] === 'needs-input' ? 0 : 1)
    return q.trim() ? fuzzyRank(all, q, (i) => i.text) : [...all].sort((a, b) => rank(a) - rank(b))
  }, [q, config.projects, worktrees, snap.worktree])
  useEffect(() => setIdx(0), [q])

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') onClose()
    else if (e.key === 'ArrowDown') { e.preventDefault(); setIdx((i) => Math.min(i + 1, items.length - 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setIdx((i) => Math.max(i - 1, 0)) }
    else if (e.key === 'Enter' && items[idx]) { e.preventDefault(); onPick(items[idx].p, items[idx].wt) }
  }

  return (
    <div className="modal-bg switcher-bg" onMouseDown={onClose}>
      <div className="switcher" data-testid="switcher" onMouseDown={(e) => e.stopPropagation()}>
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKeyDown} placeholder="Switch to worktree…" />
        <div className="switcher-list">
          {items.length === 0 && <div className="hint">No matching worktree.</div>}
          {items.slice(0, 50).map((i, n) => {
            const st = snap.worktree[keyOf({ projectId: i.p.id, path: i.wt.path })]
            return (
              <div key={`${i.p.id}${i.wt.path}`} className={`switcher-row ${n === idx ? 'sel' : ''}`} onMouseEnter={() => setIdx(n)} onClick={() => onPick(i.p, i.wt)}>
                <Dot status={st} />
                <span className="wt-name">{i.text}</span>
                <GitBadges g={gitStatus[i.p.id]?.[i.wt.path]} />
                {st && st !== 'idle' && <span className={`st st-${st}`}>{STATUS_LABEL[st]}</span>}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

function RenameDialog({ req, onClose }: { req: RenameReq; onClose: () => void }) {
  const [v, setV] = useState(req.initial)
  const empty = !v.trim()
  const done = (val: string | null) => {
    onClose()
    void req.save(val)
  }
  return (
    <div className="modal-bg" onMouseDown={onClose}>
      <form className="modal" data-testid="rename-dialog" onMouseDown={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); if (!empty || !req.required) done(v.trim() || null) }}>
        <h3>{req.title}</h3>
        <input autoFocus data-testid="rename-input" maxLength={60} value={v} placeholder={req.placeholder} onFocus={(e) => e.currentTarget.select()} onChange={(e) => setV(e.target.value)} />
        {!req.required && <div className="hint">Leave empty to go back to the original name.</div>}
        <div className="row">
          <button type="button" onClick={onClose}>Cancel</button>
          <button type="submit" className="primary" disabled={empty && req.required}>Save</button>
        </div>
      </form>
    </div>
  )
}

function GroupDialog({ project, groups, onClose, onSave }: { project: Project; groups: string[]; onClose: () => void; onSave: (group: string | null) => void }) {
  const [g, setG] = useState(project.group ?? '')
  return (
    <div className="modal-bg" onMouseDown={onClose}>
      <form className="modal" onMouseDown={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); onSave(g.trim() || null) }}>
        <h3>Group for {project.name}</h3>
        <label>Group name (empty = ungrouped)
          <input autoFocus list="group-options" value={g} onChange={(e) => setG(e.target.value)} placeholder="SaaS setup" />
          <datalist id="group-options">{groups.map((x) => <option key={x} value={x} />)}</datalist>
        </label>
        <div className="row">
          <button type="button" onClick={onClose}>Cancel</button>
          <button type="submit" className="primary">Save</button>
        </div>
      </form>
    </div>
  )
}

function CreateDialog({ project, onClose, onCreated }: { project: Project; onClose: () => void; onCreated: (res: AddWorktreeResult, runPostCreate: boolean) => void }) {
  const [info, setInfo] = useState<BranchInfo | null>(null)
  const [name, setName] = useState('')
  const [branch, setBranch] = useState('')
  const [branchTouched, setBranchTouched] = useState(false)
  const [base, setBase] = useState('')
  const [existing, setExisting] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [runPost, setRunPost] = useState(true)
  const [copyEnv, setCopyEnv] = useState(project.copyEnv === true)

  useEffect(() => {
    void window.api.listBranches(project.id).then((i) => {
      setInfo(i)
      setBase(i.defaultBranch)
    }).catch((e) => setError(errMsg(e)))
  }, [project.id])

  const submit = async () => {
    setBusy(true)
    setError(null)
    try {
      const res = await window.api.addWorktree(project.id, { name, branch: branch || name, base, useExistingBranch: existing, copyEnv })
      onCreated(res, runPost)
    } catch (e) {
      setError(errMsg(e))
      setBusy(false)
    }
  }

  return (
    <div className="modal-bg" onMouseDown={onClose}>
      <form className="modal" onMouseDown={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); void submit() }}>
        <h3>New worktree in {project.name}</h3>
        <label>
          <input type="checkbox" checked={existing} onChange={(e) => { setExisting(e.target.checked); setBranch(e.target.checked ? '' : name); setBranchTouched(false) }} /> Use an existing branch
        </label>
        <label>Name (folder)
          <input autoFocus value={name} onChange={(e) => { setName(e.target.value); if (!branchTouched && !existing) setBranch(e.target.value) }} placeholder="auth" />
        </label>
        {existing ? (
          <div className="field">Existing branch
            <BranchSelect value={branch} onChange={setBranch} branches={info?.branches ?? []} current={info?.current} defaultBranch={info?.defaultBranch} testid="branch-existing" />
          </div>
        ) : (
          <>
            <label>New branch name
              <input value={branch} onChange={(e) => { setBranch(e.target.value); setBranchTouched(true) }} placeholder="same as name" />
            </label>
            <div className="field">Base branch
              <BranchSelect value={base} onChange={setBase} branches={info?.branches ?? []} current={info?.current} defaultBranch={info?.defaultBranch} testid="branch-base" />
            </div>
          </>
        )}
        <div className="postcreate" data-testid="copy-preview">
          <label>
            <input type="checkbox" checked={copyEnv} onChange={(e) => setCopyEnv(e.target.checked)} data-testid="copy-run" /> Copy files from the main checkout (plain copy, never overwrites):
          </label>
          <code>{(project.copyPaths ?? [...DEFAULT_COPY_PATHS]).join('  ') || '(nothing listed: set it in project settings)'}</code>
        </div>
        {project.postCreateCommand ? (
          <div className="postcreate" data-testid="postcreate-preview">
            <label>
              <input type="checkbox" checked={runPost} onChange={(e) => setRunPost(e.target.checked)} data-testid="postcreate-run" /> Run post-create command in a new shell tab after creating:
            </label>
            <code>{project.postCreateCommand}</code>
          </div>
        ) : (
          <div className="hint tight">No post-create command for this project (set one with ⚙ on the project).</div>
        )}
        {error && <pre className="err">{error}</pre>}
        <div className="row">
          <button type="button" onClick={onClose}>Cancel</button>
          <button type="submit" className="primary" disabled={busy || !name || (existing ? !branch : !base)}>{busy ? 'Creating…' : 'Create & open'}</button>
        </div>
      </form>
    </div>
  )
}

function RemoveDialog({ project, wt, liveTerminals, onClose, onRemoved }: {
  project: Project
  wt: Worktree
  liveTerminals: Term[]
  onClose: () => void
  onRemoved: (warning?: string) => void
}) {
  const [deleteBranch, setDeleteBranch] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [needForce, setNeedForce] = useState(false)
  const [busy, setBusy] = useState(false)

  const go = async (force: boolean) => {
    setBusy(true)
    setError(null)
    try {
      const r = await window.api.removeWorktree(project.id, { path: wt.path, force, deleteBranch })
      onRemoved(r.branchWarning)
    } catch (e) {
      setError(errMsg(e))
      setNeedForce(true) // git refuses dirty/locked worktrees without --force: let the user decide with the real message in view
      setBusy(false)
    }
  }

  return (
    <div className="modal-bg" onMouseDown={onClose}>
      <div className="modal" onMouseDown={(e) => e.stopPropagation()}>
        <h3>Remove worktree</h3>
        <p><b>{wt.branch ?? wt.path}</b><br /><span className="path">{wt.path}</span></p>
        {liveTerminals.length > 0 && <p className="warn">{liveTerminals.length} open terminal(s) here will be killed (a running Claude session will be lost).</p>}
        <label>
          <input type="checkbox" checked={deleteBranch} onChange={(e) => setDeleteBranch(e.target.checked)} /> Also delete branch (only if fully merged)
        </label>
        {error && <pre className="err">{error}</pre>}
        {needForce && <p className="warn">Force removal discards uncommitted changes in this folder.</p>}
        <div className="row">
          <button onClick={onClose} disabled={busy}>Cancel</button>
          {needForce ? (
            <button className="danger" disabled={busy} onClick={() => void go(true)}>{busy && <Ico as={RefreshCw} size={13} className="spin" />} {busy ? 'Removing…' : 'Force remove'}</button>
          ) : (
            <button className="primary" disabled={busy} onClick={() => void go(false)}>{busy && <Ico as={RefreshCw} size={13} className="spin" />} {busy ? 'Removing…' : 'Remove'}</button>
          )}
        </div>
      </div>
    </div>
  )
}

function ProjectSetupDialog({ project, onClose, onSave }: { project: Project; onClose: () => void; onSave: (cmd: string | null, copyEnv: boolean, copyPaths: string[]) => void }) {
  const [cmd, setCmd] = useState(project.postCreateCommand ?? '')
  const [copyEnv, setCopyEnv] = useState(project.copyEnv === true)
  const [paths, setPaths] = useState((project.copyPaths ?? [...DEFAULT_COPY_PATHS]).join('\n'))
  const [found, setFound] = useState<{ name: string; dir: boolean }[] | null>(null)
  const [foundErr, setFoundErr] = useState<string | null>(null)
  const v = validatePostCreateCommand(cmd)
  const list = paths.split('\n')
  const pv = validateCopyPatterns(list)
  useEffect(() => {
    let live = true
    window.api.copyCandidates(project.id).then((c) => live && setFound(c), (e) => live && setFoundErr(errMsg(e)))
    return () => { live = false }
  }, [project.id])
  const has = (n: string) => list.some((l) => l.trim().replace(/\/+$/, '') === n)
  const add = (n: string) => setPaths((p) => (has(n) ? p : `${p.trim() ? p.replace(/\n*$/, '\n') : ''}${n}`))
  return (
    <div className="modal-bg" onMouseDown={onClose}>
      <form className="modal" data-testid="project-setup" onMouseDown={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === 'Escape' && onClose()} onSubmit={(e) => { e.preventDefault(); if (v.ok && pv.ok) onSave(v.value ?? null, copyEnv, pv.value) }}>
        <h3>{project.name}: new-worktree setup</h3>
        <label>Post-create command
          <input autoFocus value={cmd} onChange={(e) => setCmd(e.target.value)} placeholder="pnpm install" data-testid="postcreate-input" />
        </label>
        <div className="hint tight">After "Create worktree" the command is typed into a new shell tab inside the new worktree, so you can see its output. It is shown in the create dialog first, and only runs for worktrees created in this app, never for existing ones. One line; chain steps with &amp;&amp;.</div>
        {!v.ok && <pre className="err">{v.error}</pre>}
        <label>
          <input type="checkbox" checked={copyEnv} onChange={(e) => setCopyEnv(e.target.checked)} /> Copy files from the main checkout into new worktrees by default
        </label>
        <label>Files and folders to copy (one per line)
          <textarea rows={4} spellCheck={false} value={paths} onChange={(e) => setPaths(e.target.value)} data-testid="copypaths-input" placeholder={'.env*\n.claude\n.agents'} />
        </label>
        {!pv.ok && <pre className="err" data-testid="copypaths-error">{pv.error}</pre>}
        <div className="hint tight">
          New worktrees only get what git tracks, so local config such as <code>.claude</code>, <code>.agents</code> or <code>.env*</code> is missing. Listed paths are copied from the main checkout when you create a worktree: plain copy, never overwrites (files git already checked out stay as they are), symlinks are skipped, up to 2000 files / 50 MB. <code>*</code> is allowed in the last part only (<code>.env*</code>).
        </div>
        <div className="chips" data-testid="copy-candidates">
          {foundErr && <span className="hint">Could not scan the main checkout: {foundErr}</span>}
          {found && found.length === 0 && <span className="hint">Nothing untracked or ignored found at the top level of the main checkout.</span>}
          {found && found.length > 0 && <span className="hint">Found in the main checkout (click to add):</span>}
          {found?.map((c) => (
            <button type="button" key={c.name} className={`chip ${has(c.name) ? 'on' : ''}`} disabled={has(c.name)} onClick={() => add(c.name)} data-testid={`cand-${c.name}`}>
              {c.name}{c.dir ? '/' : ''}
            </button>
          ))}
        </div>
        <div className="row">
          <button type="button" onClick={onClose}>Cancel</button>
          <button type="submit" className="primary" disabled={!v.ok || !pv.ok}>Save</button>
        </div>
      </form>
    </div>
  )
}

type Draft = Record<keyof Settings, string> & { claudeArgs: string; autoStartClaude: string; notifyEnabled: string; cursorBlink: string; copyClean: string; appTheme: string; terminalTheme: string; keybindings: string; terminalKeys: string }
const toDraft = (s: Settings): Draft => ({
  autoStartClaude: String(s.autoStartClaude),
  claudeArgs: s.claudeArgs.join('\n'),
  editorCmd: s.editorCmd,
  worktreeBaseDir: s.worktreeBaseDir ?? '',
  scrollback: String(s.scrollback),
  fontSize: String(s.fontSize),
  cursorBlink: String(s.cursorBlink),
  copyClean: String(s.copyClean),
  fontFamily: s.fontFamily,
  lineHeightPct: String(s.lineHeightPct),
  letterSpacing: String(s.letterSpacing),
  appTheme: s.appTheme,
  terminalTheme: s.terminalTheme,
  readingWidthCols: String(s.readingWidthCols),
  minimumContrastRatio: String(s.minimumContrastRatio),
  markdownStyling: String(s.markdownStyling),
  keybindings: JSON.stringify(s.keybindings),
  terminalKeys: Object.entries(s.terminalKeys).map(([k, v]) => `${k} = ${encodeSend(v)}`).join('\n'),
  statusQuietMs: String(s.statusQuietMs),
  statusMinWorkMs: String(s.statusMinWorkMs),
  statusEchoMs: String(s.statusEchoMs),
  notifyEnabled: String(s.notifyEnabled),
  gitPollMs: String(s.gitPollMs)
})
const parseJsonObject = (s: string): Record<string, string> => {
  try {
    const v: unknown = JSON.parse(s)
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, string>) : {}
  } catch {
    return {}
  }
}
/** "Combo = text" lines. A line that cannot be read is kept as-is (empty text) so the validator names it instead of dropping it silently. */
const parseKeyLines = (s: string): Record<string, string> => {
  const out: Record<string, string> = {}
  for (const line of s.split('\n')) {
    const t = line.trim()
    if (!t) continue
    const i = t.indexOf('=')
    if (i < 0) out[t] = ''
    else out[t.slice(0, i).trim()] = decodeSend(t.slice(i + 1).trim())
  }
  return out
}
const num = (x: string) => (x.trim() === '' ? NaN : Number(x))
const fromDraft = (d: Draft) => ({
  autoStartClaude: d.autoStartClaude === 'true',
  claudeArgs: d.claudeArgs.split('\n').map((l) => l.trim()).filter(Boolean),
  editorCmd: d.editorCmd.trim(),
  worktreeBaseDir: d.worktreeBaseDir.trim(),
  scrollback: num(d.scrollback),
  fontSize: num(d.fontSize),
  cursorBlink: d.cursorBlink === 'true',
  copyClean: d.copyClean === 'true',
  fontFamily: d.fontFamily,
  lineHeightPct: num(d.lineHeightPct),
  letterSpacing: num(d.letterSpacing),
  readingWidthCols: num(d.readingWidthCols),
  minimumContrastRatio: num(d.minimumContrastRatio),
  markdownStyling: d.markdownStyling === 'true',
  keybindings: parseJsonObject(d.keybindings),
  terminalKeys: parseKeyLines(d.terminalKeys),
  appTheme: d.appTheme as AppThemeId,
  terminalTheme: d.terminalTheme as TerminalThemeId, // validated for real by sanitizeSettings (here and in main)
  statusQuietMs: num(d.statusQuietMs),
  statusMinWorkMs: num(d.statusMinWorkMs),
  statusEchoMs: num(d.statusEchoMs),
  notifyEnabled: d.notifyEnabled === 'true',
  gitPollMs: num(d.gitPollMs)
})

function SettingsDialog({ settings, tools, onRecheck, onClose, onSaved }: {
  settings: Settings
  tools: ToolStatus[] | null
  onRecheck: () => Promise<ToolStatus[] | null>
  onClose: () => void
  onSaved: (s: Settings) => void
}) {
  const [d, setD] = useState<Draft>(() => toDraft(settings))
  const [serverError, setServerError] = useState<string | null>(null)
  const [saved, setSaved] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [checking, setChecking] = useState(false)
  const errors = sanitizeSettings(fromDraft(d), settings).errors
  const set = (k: keyof Draft, v: string) => { setD((x) => ({ ...x, [k]: v })); setSaved(null) }
  /** One click to the settings that read best: bigger text, roomier lines, soft theme. Still needs Save like any edit. */
  const applyReadable = () => { setD((x) => ({ ...x, fontSize: '14', lineHeightPct: '125', letterSpacing: '0', terminalTheme: 'reading', readingWidthCols: '110', minimumContrastRatio: '4.5', markdownStyling: 'true', fontFamily: '"SF Mono", Menlo, Monaco, monospace' })); setSaved(null) }
  const bool = (k: 'autoStartClaude' | 'notifyEnabled' | 'cursorBlink' | 'copyClean' | 'markdownStyling') => (
    <input type="checkbox" checked={d[k] === 'true'} onChange={(e) => set(k, String(e.target.checked))} data-testid={`set-${k}`} />
  )
  const numField = (k: keyof typeof NUMBER_LIMITS, label: string, hint: string) => (
    <label>{label}
      <input inputMode="numeric" value={d[k]} onChange={(e) => set(k, e.target.value)} data-testid={`set-${k}`} />
      <small>{errors[k] ?? `${NUMBER_LIMITS[k].min}–${NUMBER_LIMITS[k].max}. ${hint}`}</small>
    </label>
  )

  const save = async () => {
    setBusy(true)
    setServerError(null)
    try {
      const next = await window.api.saveSettings(fromDraft(d))
      onSaved(next)
      setD(toDraft(next)) // shows clamped values
      setSaved('Saved.')
    } catch (e) {
      setServerError(errMsg(e))
    } finally {
      setBusy(false)
    }
  }
  const hasErrors = Object.keys(errors).length > 0

  const sections: { id: string; label: string }[] = [
    { id: 'claude', label: 'Claude' },
    { id: 'editor', label: 'Editor and worktrees' },
    { id: 'terminal', label: 'Terminal and theme' },
    { id: 'keyboard', label: 'Keyboard' },
    { id: 'status', label: 'Status and notifications' },
    { id: 'tools', label: 'Tools' }
  ]
  const [section, setSection] = useState('claude')
  const scroller = useRef<HTMLDivElement>(null)
  const goTo = (id: string) => {
    setSection(id)
    document.getElementById(`set-sec-${id}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }
  // Highlight the section nearest the top while scrolling (no timers: the scroll event only).
  const onScroll = () => {
    const box = scroller.current
    if (!box) return
    let cur = sections[0].id
    for (const sec of sections) {
      const el = document.getElementById(`set-sec-${sec.id}`)
      if (el && el.offsetTop - box.offsetTop <= box.scrollTop + 60) cur = sec.id
    }
    setSection(cur)
  }

  return (
    <div className="settings-page" data-testid="settings-dialog" onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <div className="settings-head">
        <button type="button" className="settings-back" data-testid="settings-back" onClick={onClose}><Ico as={ArrowLeft} size={14} /> Back</button>
        <h3>Settings</h3>
        {saved && <span className="saved" data-testid="settings-saved">{saved}</span>}
      </div>
      <div className="settings-body">
        <nav className="settings-nav" aria-label="Settings sections">
          {sections.map((x) => (
            <button type="button" key={x.id} className={section === x.id ? 'on' : ''} data-testid={`settings-nav-${x.id}`} onClick={() => goTo(x.id)}>{x.label}</button>
          ))}
        </nav>
        <div className="settings-scroll" ref={scroller} onScroll={onScroll}>
      <form className="modal settings-content" onSubmit={(e) => { e.preventDefault(); void save() }}>
        <fieldset id="set-sec-claude">
          <legend>Claude</legend>
          <label><span className="inline">{bool('autoStartClaude')} Start claude automatically when a worktree is opened</span>
            <small>Applies to new terminals. New session / Resume / Continue always start claude.</small></label>
          <label>Extra claude arguments (one per line)
            <textarea rows={3} value={d.claudeArgs} onChange={(e) => set('claudeArgs', e.target.value)} placeholder={'--model\nopus'} data-testid="set-claudeArgs" />
            <small>{errors.claudeArgs ?? 'Applies to new terminals. Each line is one argument, passed quoted (no shell syntax).'}</small>
          </label>
        </fieldset>

        <fieldset id="set-sec-editor">
          <legend>Editor and worktrees</legend>
          <label>Editor command
            <input value={d.editorCmd} onChange={(e) => set('editorCmd', e.target.value)} placeholder="code" data-testid="set-editorCmd" />
            <small>{errors.editorCmd ?? 'code, code-insiders or cursor. Looked up in your login shell. Applies immediately.'}</small>
          </label>
          <label>Worktree folder
            <input value={d.worktreeBaseDir} onChange={(e) => set('worktreeBaseDir', e.target.value)} placeholder="(default: ../<repo>-worktrees)" data-testid="set-worktreeBaseDir" />
            <small>{errors.worktreeBaseDir ?? 'Absolute path, outside the repo. Applies to the next worktree you create.'}</small>
          </label>
        </fieldset>

        <fieldset id="set-sec-terminal">
          <legend>Terminal and theme</legend>
          <button type="button" onClick={applyReadable} data-testid="set-readable">Use readable preset</button>
          <small>Font 14, line height 125%, Reading theme, 110-column width, contrast 4.5, markdown colouring. Fill in the fields below; Save to apply. For formatted PR text use the Reply tab.</small>
          <div className="grid2">
            {numField('fontSize', 'Font size', 'Applies live.')}
            {numField('scrollback', 'Scrollback (lines)', 'Applies live (lowering trims old lines).')}
            {numField('lineHeightPct', 'Line height (%)', 'Applies live. 100 = tight, 115–130 reads easier.')}
            {numField('letterSpacing', 'Letter spacing (px)', 'Applies live.')}
          </div>
          <label>Font
            <input value={d.fontFamily} onChange={(e) => set('fontFamily', e.target.value)} data-testid="set-fontFamily" spellCheck={false} />
            <small>{errors.fontFamily ?? 'Comma-separated font names; the first installed one is used. Applies live.'}</small>
          </label>
          <label>App theme
            <select value={d.appTheme} onChange={(e) => set('appTheme', e.target.value)} data-testid="set-appTheme">
              {Object.entries(APP_THEMES).map(([id, t]) => <option key={id} value={id}>{t.label}</option>)}
            </select>
            <small>{errors.appTheme ?? 'Colours the whole app, the code in diffs and the terminal. Applies live.'}</small>
          </label>
          <label>Terminal theme
            <select value={d.terminalTheme} onChange={(e) => set('terminalTheme', e.target.value)} data-testid="set-terminalTheme">
              {Object.entries(TERMINAL_THEMES).map(([id, t]) => <option key={id} value={id}>{t.label}</option>)}
            </select>
            <small>{errors.terminalTheme ?? 'The default follows the app theme; pick another to override it. Applies live.'}</small>
          </label>
          <div className="grid2">
            <label>Reading width (columns)
              <input inputMode="numeric" value={d.readingWidthCols} onChange={(e) => set('readingWidthCols', e.target.value)} data-testid="set-readingWidthCols" />
              <small>{errors.readingWidthCols ?? `0 = off (full width), else ${READING_WIDTH.min}–${READING_WIDTH.max}. Caps and centres the text; Claude re-wraps to fit. Applies live.`}</small>
            </label>
            <label>Minimum contrast
              <input inputMode="decimal" value={d.minimumContrastRatio} onChange={(e) => set('minimumContrastRatio', e.target.value)} data-testid="set-minimumContrastRatio" />
              <small>{errors.minimumContrastRatio ?? `1 = off, up to ${CONTRAST_RATIO.max}. 4.5 lifts dim grey text to a readable level. Applies live.`}</small>
            </label>
          </div>
          <label><span className="inline">{bool('markdownStyling')} Colour markdown and diffs in Claude's output</span><small>Applies live, Claude terminals only. Leftover markdown (## headings, **bold**, `code`) and ```diff blocks get colour, and code blocks get a copy button. Colour only: no text is changed or sent anywhere.</small></label>
          <label><span className="inline">{bool('cursorBlink')} Blinking cursor</span><small>Applies live. Costs idle CPU (~7% per visible terminal).</small></label>
          <label><span className="inline">{bool('copyClean')} Copy clean by default</span><small>Applies live. ⌘C unwraps lines and removes the indent and borders (code blocks are kept). ⌘⇧C always copies clean.</small></label>
        </fieldset>

        <fieldset id="set-sec-keyboard">
          <legend>Keyboard</legend>
          <small>App shortcuts. Click a field and press the new keys (must include ⌘). Backspace resets it. Applies live; the app menu keeps showing the defaults.</small>
          <div className="keys-grid" data-testid="keybindings">
            {APP_ACTIONS.map((a) => {
              const over = parseJsonObject(d.keybindings)
              const cur = effectiveBindings(over)[a.id]
              return (
                <div className="key-row" key={a.id}>
                  <span>{a.label}</span>
                  <input
                    readOnly
                    data-keyrec
                    data-testid={`key-${a.id}`}
                    className={cur !== a.combo ? 'changed' : ''}
                    value={cur}
                    onKeyDown={(e) => {
                      if (e.key === 'Tab') return
                      e.preventDefault()
                      e.stopPropagation()
                      if (isModifierOnly(e.code)) return
                      const next = { ...over }
                      if (e.key === 'Backspace' || e.key === 'Delete') delete next[a.id]
                      else if (e.key === 'Escape') return void e.currentTarget.blur()
                      else {
                        const c = comboFromEvent(e.nativeEvent)
                        if (!c) return
                        if (c === a.combo) delete next[a.id]
                        else next[a.id] = c
                      }
                      set('keybindings', JSON.stringify(next))
                    }}
                  />
                  <button type="button" className="mini" disabled={cur === a.combo} onClick={() => { const n = { ...over }; delete n[a.id]; set('keybindings', JSON.stringify(n)) }}>Reset</button>
                </div>
              )
            })}
          </div>
          {errors.keybindings && <small className="err-text" data-testid="keybindings-error">{errors.keybindings}</small>}
          <label>Terminal keys
            <textarea rows={5} spellCheck={false} value={d.terminalKeys} onChange={(e) => set('terminalKeys', e.target.value)} data-testid="set-terminalKeys" />
            <small className={errors.terminalKeys ? 'err-text' : ''}>{errors.terminalKeys ?? 'One per line: Combo = text typed into the terminal. Escapes: \\x1b (Esc), \\r, \\n, \\t. Example: Shift+Enter = \\x1b\\r (newline in Claude). Applies live.'}</small>
          </label>
        </fieldset>

        <fieldset id="set-sec-status">
          <legend>Status and notifications</legend>
          <div className="grid2">
            {numField('statusQuietMs', 'Quiet before "not working" (ms)', 'Applies live.')}
            {numField('statusMinWorkMs', 'Min work for "finished" (ms)', 'Applies live.')}
            {numField('statusEchoMs', 'Echo window (ms)', 'Applies live.')}
            {numField('gitPollMs', 'Git refresh interval (ms)', 'Applies live. Never faster than 5 s.')}
          </div>
          <label><span className="inline">{bool('notifyEnabled')} macOS notifications</span><small>Applies live.</small></label>
        </fieldset>

        <fieldset id="set-sec-tools" data-testid="tools-check">
          <legend>Tools</legend>
          {!tools && <div className="hint tight">Checking…</div>}
          {tools?.map((t) => (
            <div key={t.id} className={`tool ${t.found ? 'ok' : 'missing'}`} data-tool={t.id} data-found={t.found}>
              <b>{t.found ? '✓' : '✗'} {t.label}</b> <span className="path">{t.found ? t.path : t.advice}</span>
            </div>
          ))}
          <button type="button" disabled={checking} onClick={() => { setChecking(true); void onRecheck().finally(() => setChecking(false)) }}>{checking ? 'Checking…' : 'Check tools'}</button>
        </fieldset>

        {serverError && <pre className="err">{serverError}</pre>}
        <div className="row settings-foot">
          <button type="button" onClick={onClose}>Close</button>
          <button type="submit" className="primary" disabled={busy || hasErrors} data-testid="settings-save">Save</button>
        </div>
      </form>
        </div>
      </div>
    </div>
  )
}

function DiffView({ text }: { text: string }) {
  return (
    <pre className="diff" data-testid="hooks-diff">
      {text.split('\n').map((l, i) => (
        <div key={i} className={l.startsWith('+ ') ? 'add' : l.startsWith('- ') ? 'del' : 'ctx'}>{l || ' '}</div>
      ))}
    </pre>
  )
}

/**
 * Opt-in status hooks. Shows, per worktree, exactly what would change in `<worktree>/.claude/settings.local.json`
 * (a real diff), and only writes after an explicit confirm. Never touches ~/.claude.
 */
function HooksDialog({ project, onClose }: { project: Project; onClose: () => void }) {
  const [mode, setMode] = useState<HooksMode>('install')
  const [pv, setPv] = useState<HooksPreview | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [pick, setPick] = useState<Record<string, boolean>>({})
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<HooksApplyResult | null>(null)

  const load = useCallback(
    async (m: HooksMode) => {
      setPv(null)
      setErr(null)
      try {
        const r = await window.api.hooksPreview(project.id, m)
        setPv(r)
        setPick(Object.fromEntries(r.items.map((i) => [i.path, i.changed && !i.error])))
      } catch (e) {
        setErr(errMsg(e))
      }
    },
    [project.id]
  )
  useEffect(() => void load(mode), [mode, load])

  const chosen = pv?.items.filter((i) => pick[i.path] && i.changed && !i.error) ?? []
  const apply = async () => {
    setBusy(true)
    setErr(null)
    try {
      const r = await window.api.hooksApply(project.id, mode, chosen.map((i) => ({ path: i.path, digest: i.digest })))
      setResult(r)
      await load(mode)
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="modal-bg" onMouseDown={onClose}>
      <div className="modal wide" data-testid="hooks-dialog" onMouseDown={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
        <h3>{project.name}: status hooks (opt-in)</h3>
        <div className="hint tight">
          Claude Code can tell Fanout when a turn starts or ends and when it is waiting for permission, instead of the app guessing from terminal output. Output heuristics stay the default and the fallback for any terminal without hooks.
          Each hook runs a small script in this app's data folder that appends one line (event name, terminal id, session id, folder, time) to an events file there. No prompt or transcript text, no network. Claude only runs project hooks after you accept its folder trust prompt, and hooks apply to Claude sessions started after they are installed.
        </div>
        <div className="row left">
          <label className="inline"><input type="radio" name="hooks-mode" checked={mode === 'install'} onChange={() => { setMode('install'); setResult(null) }} data-testid="hooks-mode-install" /> Install</label>
          <label className="inline"><input type="radio" name="hooks-mode" checked={mode === 'remove'} onChange={() => { setMode('remove'); setResult(null) }} data-testid="hooks-mode-remove" /> Remove</label>
        </div>
        {!pv && !err && <div className="hint tight">Reading settings files…</div>}
        {pv && (
          <>
            <details>
              <summary>The script and events file ({pv.events.join(', ')})</summary>
              <div className="hint tight">Script (written to <code>{pv.scriptPath}</code> on install):</div>
              <pre className="diff" data-testid="hooks-script">{pv.scriptText}</pre>
              <div className="hint tight">Events file: <code>{pv.eventsPath}</code></div>
            </details>
            {pv.items.map((i) => (
              <div key={i.path} className="hook-item" data-testid="hooks-item" data-wt={i.label} data-changed={i.changed} data-state={i.state}>
                <label className="inline">
                  <input type="checkbox" disabled={!i.changed || !!i.error} checked={!!pick[i.path] && i.changed && !i.error} onChange={(e) => setPick((m) => ({ ...m, [i.path]: e.target.checked }))} />
                  <b>{i.label}</b>{i.isMain && <em> main checkout</em>} <span className="path">{i.state === 'installed' ? 'hooks installed' : i.state === 'partial' ? 'hooks partly installed' : i.state === 'invalid' ? 'invalid settings file' : 'no hooks'}</span>
                </label>
                <div className="path">{i.settingsFile}</div>
                {i.error ? <pre className="err">{i.error}</pre> : <div className="hint tight">{i.summary}</div>}
                {i.changed && <DiffView text={i.diff} />}
                {mode === 'install' && i.changed && i.gitIgnored === false && <div className="hint tight warn">This new file is not ignored by git: it will show up as untracked in this worktree. Add <code>.claude/settings.local.json</code> to .gitignore or .git/info/exclude if you do not want that.</div>}
              </div>
            ))}
          </>
        )}
        {result && (
          <div className="hint tight" data-testid="hooks-result">
            {result.written.length > 0 && <div>Wrote {result.written.length} file(s). {mode === 'install' ? 'Restart Claude sessions in those worktrees for hooks to take effect.' : 'Running sessions keep their hooks until restarted.'}</div>}
            {result.unchanged.length > 0 && <div>{result.unchanged.length} already up to date.</div>}
            {result.errors.map((e) => <pre key={e.path} className="err">{e.path}: {e.error}</pre>)}
          </div>
        )}
        {err && <pre className="err">{err}</pre>}
        <div className="row">
          <button type="button" onClick={onClose}>Close</button>
          <button type="button" className="primary" disabled={busy || chosen.length === 0} data-testid="hooks-confirm" onClick={() => void apply()}>
            {busy ? 'Writing…' : mode === 'install' ? `Confirm: write hooks to ${chosen.length} file(s)` : `Confirm: remove hooks from ${chosen.length} file(s)`}
          </button>
        </div>
      </div>
    </div>
  )
}

/** Pick two or more worktrees (any project) and write a .code-workspace so one VS Code window shows them all. */
function WorkspaceDialog({ config, worktrees, preselect, onClose }: { config: Config; worktrees: Record<string, Worktree[]>; preselect: Sel[]; onClose: () => void }) {
  const [picked, setPicked] = useState<Record<string, boolean>>(() => Object.fromEntries(preselect.map((s) => [keyOf(s), true])))
  const [name, setName] = useState('feature')
  const [dir, setDir] = useState<string | undefined>(undefined)
  const [pv, setPv] = useState<WorkspacePreview | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [overwrite, setOverwrite] = useState(false)
  const [written, setWritten] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const all = config.projects.flatMap((p) => (worktrees[p.id] ?? []).map((wt) => ({ p, wt })))
  const selection = all.filter(({ p, wt }) => picked[keyOf({ projectId: p.id, path: wt.path })]).map(({ p, wt }) => ({ projectId: p.id, path: wt.path }))
  const input = { selection, name, dir }
  const selKey = JSON.stringify(input)

  useEffect(() => {
    setWritten(null)
    setOverwrite(false)
    if (selection.length < 2) {
      setPv(null)
      setErr(selection.length ? 'Choose at least two worktrees' : null)
      return
    }
    let live = true
    window.api.workspacePreview(input).then(
      (r) => live && (setPv(r), setErr(null)),
      (e) => live && (setPv(null), setErr(errMsg(e)))
    )
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selKey])

  const write = async (open: boolean) => {
    setBusy(true)
    setErr(null)
    try {
      const r = await window.api.workspaceWrite(input, overwrite)
      setWritten(r.target)
      if (open) await window.api.workspaceOpen(input)
      setPv(await window.api.workspacePreview(input).catch(() => pv))
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy(false)
    }
  }
  const canWrite = !!pv && !busy && (!pv.exists || overwrite)

  return (
    <div className="modal-bg" onMouseDown={onClose}>
      <div className="modal wide" data-testid="workspace-dialog" onMouseDown={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
        <h3>VS Code workspace</h3>
        <div className="hint tight">One VS Code window with several worktrees (for example frontend and backend for one feature). Pick two or more.</div>
        <div className="ws-list">
          {all.map(({ p, wt }) => {
            const k = keyOf({ projectId: p.id, path: wt.path })
            return (
              <label key={k} className="inline" data-testid="ws-wt" data-wt={`${p.name} / ${wt.branch ?? wt.path}`}>
                <input type="checkbox" checked={!!picked[k]} onChange={(e) => setPicked((m) => ({ ...m, [k]: e.target.checked }))} /> {p.name} / {wt.branch ?? wt.path.split('/').pop()}{wt.isMain && <em> main</em>}
              </label>
            )
          })}
        </div>
        <label>File name
          <input value={name} onChange={(e) => setName(e.target.value)} data-testid="ws-name" />
        </label>
        <div className="row left">
          <button type="button" data-testid="ws-choose" onClick={() => void window.api.workspaceChooseDir().then((d) => d && setDir(d)).catch((e) => setErr(errMsg(e)))}>Choose folder…</button>
          {dir && <button type="button" onClick={() => setDir(undefined)}>Use the app folder</button>}
        </div>
        {pv && (
          <>
            <div className="hint tight">Will write to:</div>
            <code data-testid="ws-target">{pv.target}</code>
            {!pv.isDefaultDir && <div className="hint tight warn">This is a folder you chose. If it is inside a repository, the file will show up there.</div>}
            <pre className="diff" data-testid="ws-content">{pv.content}</pre>
            {pv.exists && (
              <label className="inline warn"><input type="checkbox" checked={overwrite} onChange={(e) => setOverwrite(e.target.checked)} data-testid="ws-overwrite" /> That file already exists. Replace it.</label>
            )}
          </>
        )}
        {written && <div className="hint tight" data-testid="ws-written">Written: {written}</div>}
        {err && <pre className="err">{err}</pre>}
        <div className="row">
          <button type="button" onClick={onClose}>Close</button>
          {written && <button type="button" data-testid="ws-open" onClick={() => void window.api.workspaceOpen(input).catch((e) => setErr(errMsg(e)))}>Open in VS Code</button>}
          <button type="button" disabled={!canWrite} data-testid="ws-write" onClick={() => void write(false)}>Write file</button>
          <button type="button" className="primary" disabled={!canWrite} data-testid="ws-write-open" onClick={() => void write(true)}>Write &amp; open in VS Code</button>
        </div>
      </div>
    </div>
  )
}
