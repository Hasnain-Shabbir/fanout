import type { ChatAllow } from './chatAllow'
import { DEFAULT_NOTIFY_SOUNDS, type NotifySounds } from './notifications'
import { DEFAULT_TERMINAL_KEYS } from './keybindings'
import type { AppThemeId } from './appThemes'
import type { TerminalThemeId } from './terminalThemes'

export interface Project {
  id: string
  name: string
  repoPath: string
  group?: string
  /** Typed into a new shell tab (in the new worktree) after "Create worktree". Single line. Never run for worktrees that already existed. */
  postCreateCommand?: string
  /** Default `--model` for new Claude sessions of this project (alias or model id; validated by `validateModel` on save and on use). */
  model?: string
  /** Copy the files in `copyPaths` from the main checkout into new worktrees (plain file copy, never overwrites). Absent means yes. */
  copyEnv?: boolean
  /** What to copy: paths relative to the main checkout (`.claude`, `.agents`, `.env*`). Absent = [`.env*`]. */
  copyPaths?: string[]
  muted?: boolean
  /** What "Always allow" in a chat remembered; used by every chat of the project. */
  chatAllow?: ChatAllow
  /** Name of the `Settings.claudeAccounts` entry its terminals sign in as. Absent = the default login (~/.claude). */
  account?: string
  /** Display-only names, keyed by worktree path. The real branch/folder is never renamed. */
  worktreeNames?: Record<string, string>
  /** Display-only names for Claude sessions, keyed by session id (kept here: we never write under ~/.claude). */
  sessionNames?: Record<string, string>
}

export interface Worktree {
  path: string
  branch: string | null // null when detached
  head: string
  isMain: boolean
  detached: boolean
  locked: boolean
  prunable: boolean
}

/** A second Claude login: its own config folder, used as CLAUDE_CONFIG_DIR. The app never reads or stores credentials. */
export interface ClaudeAccount {
  name: string
  configDir: string // absolute, or starting with ~/
}

export interface Settings {
  claudeAccounts: ClaudeAccount[]
  /** What to call the default login (~/.claude) in badges. */
  defaultAccountName: string
  autoStartClaude: boolean
  claudeArgs: string[]
  editorCmd: string // 'code' | 'code-insiders' | 'cursor'
  worktreeBaseDir?: string // default: sibling "<repo>-worktrees"
  scrollback: number
  fontSize: number
  /** A terminal with no (non-echo) output for this long stops being "Working". */
  statusQuietMs: number
  /** "Finished" notification only if Claude worked at least this long. */
  statusMinWorkMs: number
  /** Output within this window after your keystroke or a resize is treated as echo/redraw, not work. */
  statusEchoMs: number
  notifyEnabled: boolean
  notifySounds: NotifySounds
  /** Where a click on a file link in terminal output opens: the worktree's Files tab beside the terminal, or the external editor (⇧-click = the other one). Applies live. */
  fileLinks: 'fanout' | 'editor'
  /** Opt-in: ask GitHub once a day whether a newer release exists (the app's only network request). Applies live. */
  updateCheck: boolean
  /** Git status polling interval for expanded projects. Clamped to >= 5000. */
  gitPollMs: number
  /** Blinking cursor repaints the terminal ~2x/sec forever, costing ~7% CPU per visible idle terminal. Off by default. */
  cursorBlink: boolean
  /** Plain Cmd+C also copies "clean" (unwrapped, no indent/borders). Cmd+Shift+C always does. */
  copyClean: boolean
  /** Terminal font stack (CSS font-family list). Applies live. */
  fontFamily: string
  /** Line height as a percentage of the font size (100 = tight, 120 = roomier). Applies live. */
  lineHeightPct: number
  /** Extra space between characters in px. Applies live. */
  letterSpacing: number
  /** Whole-app colour theme: UI, code/diff colours and (unless overridden by `terminalTheme`) the terminal. Applies live. */
  appTheme: AppThemeId
  terminalTheme: TerminalThemeId
  /** Caps the terminal's text width in columns and centres it (the pty follows, so Claude re-wraps). 0 = off, else 60–200. Applies live. */
  readingWidthCols: number
  /** xterm minimumContrastRatio: 1 = off, up to 21 (4.5 = WCAG AA). Lifts dim text without recolouring everything. Applies live. */
  minimumContrastRatio: number
  /** Colour raw markdown in Claude's output (headings, **bold**, `code`, diff blocks) and add a copy button on code fences. Colour only; no text changes. Claude terminals only. Applies live. */
  markdownStyling: boolean
  /** The Files editor. Both apply live. */
  editorWordWrap: boolean
  editorAutoSave: boolean
  /** App shortcut overrides: action id -> combo like "Cmd+Shift+P" (defaults in shared/keybindings.ts). Applies live. */
  keybindings: Record<string, string>
  /** Keys typed into the terminal: combo -> text (e.g. "Shift+Enter" -> ESC CR). Applies live. */
  terminalKeys: Record<string, string>
}

/** One worktree taking part in a group, with the role it plays ("Frontend", "Backend"). */
export interface GroupMember {
  projectId: string
  worktreePath: string
  role: string
}

/**
 * A group: one feature worked on in several repos at once. It owns a folder in the app's data dir (never in a repo) that
 * holds the shared memory (scope copy, brief, contract, ADRs). Claude sessions only ever get that folder.
 */
export interface Group {
  id: string
  name: string
  /** Folder name under <data>/groups/. */
  slug: string
  members: GroupMember[]
  /** Folder the scope is imported from. Read by the app only, never given to a session. */
  referenceDir?: string
  /** Files inside referenceDir (relative, posix) the import starts from. */
  scopeEntries?: string[]
  createdAt: number
}

/** A prompt for a group session. Never sent for the user: the renderer puts it in the session's input box. */
export interface GroupPromptResult {
  text: string
  /** The member the text is for. */
  target: GroupMember
}

export interface ScopeUnresolved {
  from: string
  raw: string
  reason: string
  severity: 'missed' | 'skipped'
}
export interface ScopeImportResult {
  importedAt: string
  entries: number
  slices: number
  /** Approximate tokens if every copied file were read (characters / 4). */
  tokens: number
  unresolved: ScopeUnresolved[]
  truncated: boolean
}
export interface ScopeStatusInfo {
  importedAt: string
  referenceName: string
  entries: string[]
  items: { file: string; kind: 'entry' | 'slice'; source: string; section?: string; lines?: [number, number]; tokens: number; state: 'same' | 'changed' | 'missing' }[]
  unresolved: ScopeUnresolved[]
  truncated: boolean
}

/** One tab of a saved workspace. Claude tabs carry the id of the session to resume (when it had one). */
/** Result of choosing a project folder: added, or a folder that is not a repository yet (main remembers it for `projects:initRepo`). */
export type AddProjectResult = { project: Project } | { needsInit: string } | null

export interface SavedTab {
  kind: 'claude' | 'shell' | 'diff' | 'reply' | 'files' | 'gfiles'
  projectId: string
  worktreePath: string
  title: string
  sessionId?: string
  groupId?: string
}

export type SavedNode = { t: 'leaf'; id: string } | { t: 'split'; id: string; dir: 'row' | 'col'; ratio: number; a: SavedNode; b: SavedNode }

/** A saved screen: which tabs are open, how the panes are split, and a little of the sidebar/theme. Tabs are referenced by index. */
export interface SavedWorkspace {
  id: string
  name: string
  savedAt: number
  tabs: SavedTab[]
  tree: SavedNode
  panes: Record<string, { tabs: number[]; active?: number }>
  focus: string
  collapsed: Record<string, boolean>
  sidebarW?: number
  appTheme?: AppThemeId
}

export interface Config {
  schemaVersion: 1
  projects: Project[]
  groups: Group[]
  workspaces: SavedWorkspace[]
  /** collapsed: project ids and `group:<name>` keys. */
  ui: { collapsed: Record<string, boolean>; sidebarHidden: boolean; /** ms timestamp of the last automatic update check. */ updateCheckedAt?: number }
  settings: Settings
}

export interface BranchInfo {
  current: string | null
  defaultBranch: string
  branches: string[]
}

export interface AddWorktreeInput {
  name: string
  branch: string
  base: string
  useExistingBranch: boolean
  /** Also copy .env* files from the main checkout (done in main as a plain file copy). */
  copyEnv?: boolean
}

export interface AddWorktreeResult {
  path: string
  /** Relative paths copied into the new worktree from the main checkout (capped list). */
  envCopied: string[]
  /** Set when the copy stopped at its file/size limit. */
  copyTruncated?: boolean
  envWarning?: string
}

export interface RemoveWorktreeInput {
  path: string
  force: boolean
  deleteBranch: boolean
}

export type TerminalKind = 'claude' | 'shell'

/** How a Claude terminal starts. `resume` ids are validated (UUID-like) in main before use. */
export type SessionLaunch = { mode: 'new' } | { mode: 'continue' } | { mode: 'resume'; id: string }

export interface CreatePtyInput {
  projectId: string
  worktreePath: string
  kind: TerminalKind
  cols: number
  rows: number
  /** Explicit user action (new/continue/resume/restart): starts claude even if autoStartClaude is off. Absent = plain worktree click. */
  session?: SessionLaunch
  /** Claude tabs only: start as a member of this group (main builds `--add-dir <group folder>` and the role pointer from config; the worktree must be a member). */
  groupId?: string
  /** Shell tabs only: run the project's post-create command (read from config in main, never sent by the renderer). Allowed once, only for a worktree created in this app session. */
  postCreate?: boolean
  /** Claude tabs only: the id the new conversation should use (`claude --session-id`), so the tab can be resumed later. Not with resume/continue. */
  newSessionId?: string
  /** Claude tabs only: one-off `--model` for this session; wins over the project default. Validated in main. */
  model?: string
}

/** One Claude session file for a worktree (read-only view; titles are shown in the UI only). */
export interface SessionMeta {
  id: string
  title: string
  updatedAt: number // ms since epoch (file mtime)
  messageCount: number
  unreadable: boolean
}

/** The newest Claude reply of a worktree (the assistant text since the last prompt), shown as read-only markdown. */
export interface LatestReply {
  sessionId: string
  updatedAt: number // ms since epoch (file mtime)
  prompt: string // the prompt it answers, one line, truncated
  text: string // markdown, capped
  truncated: boolean // text was cut (cap) or began before the part of the file we read
}

/** Files of a worktree for the Files tab: tracked + untracked-not-ignored paths (relative), with git status per changed path. */
export interface FileList {
  paths: string[]
  /** Folders with no listed files in them (git does not know them). */
  dirs: string[]
  truncated: boolean
  status: Record<string, DiffStatus>
}

/** Token use of the newest Claude reply in a session (what `/context` mostly shows as the total). */
export interface SessionUsage {
  sessionId: string
  updatedAt: number
  model: string
  /** input + cache read + cache creation + output of the last reply = roughly what the next turn starts with. */
  contextTokens: number
  inputTokens: number
  cacheReadTokens: number
  cacheCreationTokens: number
  outputTokens: number
  /** Assumed window (200k, or 1M once the context has outgrown 200k). Not read from Claude: an estimate. */
  windowTokens: number
}

export type PtyStatus = 'working' | 'needs-input' | 'idle' | 'exited'

/** Pushed main -> renderer whenever any status changes. Worktree keys are `${projectId}::${path}`. */
export interface StatusSnapshot {
  pty: Record<string, PtyStatus>
  worktree: Record<string, PtyStatus>
  /** pty ids whose status is currently driven by Claude Code hook events (absent = output heuristics). */
  hooked?: Record<string, boolean>
}

/** What a diff view compares: the working tree against HEAD, or against the merge-base with the default branch (the PR view). */
export type DiffMode = 'changes' | 'branch'
/** A added, M modified, D deleted, R renamed, T type change, U untracked (new, not yet added). */
export type DiffStatus = 'A' | 'M' | 'D' | 'R' | 'T' | 'U'

export interface DiffFile {
  path: string
  /** Set for renames. */
  oldPath?: string
  status: DiffStatus
  added: number | null // null = binary
  deleted: number | null
}

export interface DiffSummary {
  mode: DiffMode
  /** For 'branch': the base branch name the merge-base was taken with. */
  baseLabel: string | null
  /** Short sha the comparison starts from (HEAD or the merge-base). */
  from: string
  files: DiffFile[]
  /** More changed files than we list. */
  truncated: boolean
}

export interface FileDiff {
  patch: string
  binary: boolean
  /** The patch was cut at the size limit. */
  truncated: boolean
}

/** A TCP listener whose process runs inside a worktree (detected passively; see main/servers). */
export interface ServerInfo {
  pid: number
  command: string
  port: number
  /** Resident memory (MB) and CPU % of the process at the last scan; absent when `ps` did not report it. */
  memMb?: number
  cpu?: number
}

export interface WorktreeGitStatus {
  dirty: number // changed + untracked paths
  ahead: number
  behind: number
  upstream: string | null
}

export const DEFAULT_SETTINGS: Settings = {
  autoStartClaude: true,
  claudeArgs: [],
  claudeAccounts: [],
  defaultAccountName: 'Default',
  editorCmd: 'code',
  scrollback: 10000,
  fontSize: 14,
  statusQuietMs: 3000,
  statusMinWorkMs: 5000,
  statusEchoMs: 400,
  notifyEnabled: true,
  notifySounds: { ...DEFAULT_NOTIFY_SOUNDS },
  fileLinks: 'fanout',
  updateCheck: false,
  gitPollMs: 12000,
  cursorBlink: false,
  copyClean: false,
  fontFamily: 'Menlo, "SF Mono", Monaco, monospace',
  lineHeightPct: 125,
  letterSpacing: 0,
  appTheme: 'fanout',
  terminalTheme: 'midnight',
  readingWidthCols: 110,
  minimumContrastRatio: 4.5,
  markdownStyling: true,
  editorWordWrap: false,
  editorAutoSave: false,
  keybindings: {},
  terminalKeys: { ...DEFAULT_TERMINAL_KEYS }
}

// ---- M4b: status hooks installer (types in hooksTypes.ts) ----

export type { HooksApplyResult, HooksMode, HooksPreview, HooksPreviewItem } from './hooksTypes'

// ---- M4b: .code-workspace generation ----

export interface WorkspaceInput {
  /** Worktrees to include; every one is re-validated against git's worktree list in main. */
  selection: { projectId: string; path: string }[]
  name: string
  /** Absent = the app's own folder. Otherwise it must be a folder returned by `workspace:chooseDir` this session. */
  dir?: string
}

export interface WorkspacePreview {
  target: string
  dir: string
  isDefaultDir: boolean
  exists: boolean
  content: string
  folders: { path: string; name: string }[]
}
