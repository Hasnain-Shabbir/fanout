import { execFile, spawn } from 'node:child_process'
import { limited } from './proc/limiter'
import { join, sep } from 'node:path'
import { randomUUID } from 'node:crypto'
import { homedir } from 'node:os'
import { existsSync, readdirSync, realpathSync } from 'node:fs'
import { BrowserWindow, Menu, app, dialog, ipcMain, shell } from 'electron'
import type { AddProjectResult, AddWorktreeInput, AddWorktreeResult, BranchInfo, Config, CreatePtyInput, HooksApplyResult, HooksMode, HooksPreview, HooksPreviewItem, Project, PtyStatus, WorkspaceInput, WorkspacePreview, DiffMode, DiffSummary, FileDiff, Group, GroupMember, GroupPromptResult, RemoveWorktreeInput, LatestReply, FileList, SavedWorkspace, SessionUsage, ServerInfo, SessionMeta, Settings, Worktree, WorktreeGitStatus } from '../shared/types'
import { gotoArg } from '../shared/links'
import { sanitizeSettings, validateLabel, validatePostCreateCommand } from '../shared/settingsValidation'
import { adviceFor, parseCommandV, type ToolStatus } from '../shared/tools'
import { defaultSessionsDir, isSessionId, latestReply, latestUsage, listSessions } from './claude/sessions'
import { ConfigStore } from './config/store'
import { DATA_DIR_NAME, migrateLegacyDataDir } from './config/migrateDataDir'
import { GitError, addWorktree, initRepoWithCommit, branchInfo, copyCandidates, diffSummary, fileDiff, listFiles, isPathIgnored, listWorktrees, removeWorktree, repoStatuses, repoToplevel } from './git/git'
import { isInside, resolveInsideWorktree } from './links/links'
import { readWorktreeFile, writeWorktreeFile } from './worktree/editFile'
import { createGroupFile, deleteGroupFile, listGroupFiles, readGroupFile, writeGroupFile } from './groups/files'
import { copyAdrs, groupDirOf, groupsRoot, removeGroupFolder, scaffoldGroupFolder, writeGroupDoc } from './groups/folder'
import { importScope, scopeStatus, type ImportResult, type ScopeStatus } from './groups/scope'
import { uniqueSlug, type RoleLine } from '../shared/groupTemplates'
import { buildGroupPrompt, groupLaunchArgs, isPromptAction, OTHER_ACTIONS } from '../shared/groupPrompts'
import { copyIntoWorktree } from './worktree/copyFiles'
import { DEFAULT_COPY_PATHS, validateCopyPatterns } from '../shared/copyPaths'
import { Notifier } from './notify/notify'
import { TrayIcon, type WaitingItem } from './notify/tray'
import { serversByWorktree } from './servers/servers'
import { PtyManager } from './pty/PtyManager'
import { createBatcher } from './pty/batcher'
import { StatusService } from './status/service'
import { needsInputCount, shouldNotify, worktreeKey } from './status/status'
import { HOOK_EVENTS, SETTINGS_REL_PATH, digest, hookState, planInstall, planRemove } from '../shared/hooksConfig'
import { MAX_WORKSPACES, validateWorkspace } from '../shared/workspaces'
import { parseContextReport, type ContextReport } from '../shared/contextReport'
import { buildWorkspace, validateFolders, validateWorkspaceName, workspaceFileName } from '../shared/workspace'
import { hookScript, type HookEvent } from './hooks/events'
import { EventsWatcher, ensureHookScript, hookPaths, readSettingsFile, writeSettingsFile } from './hooks/files'
import { defaultWorkspaceDir, targetState, writeWorkspaceFile } from './workspace/workspace'

// If the terminal that launched the app (npm run dev, or `| tail`) goes away, writing to stdout/stderr fails
// with EPIPE. That must never surface as an "Uncaught Exception" dialog: logging is best-effort.
for (const s of [process.stdout, process.stderr]) {
  s?.on?.('error', (e: NodeJS.ErrnoException) => {
    if (e.code !== 'EPIPE') throw e
  })
}

// A stray async failure (e.g. spawn EAGAIN) must never take the whole app down. Log the message only, never terminal text.
process.on('uncaughtException', (e) => console.error('[main] uncaughtException:', e?.message ?? e))
process.on('unhandledRejection', (e) => console.error('[main] unhandledRejection:', (e as Error)?.message ?? e))

app.setName('Fanout')
// FANOUT_DATA_DIR is for tests only; default is ~/Library/Application Support/Fanout (copied once from the pre-rename folder).
if (!process.env.FANOUT_DATA_DIR) migrateLegacyDataDir(app.getPath('appData'))
app.setPath('userData', process.env.FANOUT_DATA_DIR || join(app.getPath('appData'), DATA_DIR_NAME))

let win: BrowserWindow | null = null
let store: ConfigStore
let ptys: PtyManager
let status: StatusService
let notifier: Notifier
let tray: TrayIcon
let hookWatcher: EventsWatcher | null = null
/** Folders the user picked with the native dialog this session (the only non-default places a workspace file may go). */
const approvedWorkspaceDirs = new Set<string>()
/** Worktree the renderer is showing; used to skip notifications for what you're already looking at. */
let activeKey: string | null = null
let lastWorktreeStatus: Record<string, PtyStatus> = {}
/**
 * Worktrees created through this app in this session whose post-create command has not run yet.
 * The post-create command only ever runs for these (never for pre-existing worktrees), once.
 */
const pendingPostCreate = new Set<string>()

const send = (channel: string, ...args: unknown[]) => {
  if (win && !win.isDestroyed()) win.webContents.send(channel, ...args)
}

type Result<T> = { ok: true; value: T } | { ok: false; error: string }

/** All handlers return a Result so the renderer gets the real error text (git stderr etc.). */
function handle<A extends unknown[], T>(channel: string, fn: (...args: A) => T | Promise<T>): void {
  ipcMain.handle(channel, async (_e, ...args): Promise<Result<T>> => {
    try {
      return { ok: true, value: await fn(...(args as A)) }
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) }
    }
  })
}

function project(id: string): Project {
  const p = store.get().projects.find((x) => x.id === id)
  if (!p) throw new Error('Unknown project')
  return p
}

/** Paths only ever come from git's own worktree list of a known project. */
async function knownWorktree(projectId: string, path: string): Promise<{ p: Project; wt: Worktree }> {
  const p = project(projectId)
  const wt = (await listWorktrees(p.repoPath)).find((w) => w.path === path)
  if (!wt) throw new Error('Not a worktree of this project')
  return { p, wt }
}

function safeReal(p: string): string | null {
  try {
    return realpathSync(p)
  } catch {
    return null
  }
}

let resolvedShell: string | undefined
function userShell(): string {
  return (resolvedShell ??= process.env.SHELL || '/bin/zsh')
}

/** GUI apps get a minimal PATH, so resolve tools via the user's login shell (fixed script, no interpolation). */
function resolveTool(cmd: string): Promise<string | null> {
  return limited(() => resolveToolRaw(cmd)).catch(() => null)
}

function resolveToolRaw(cmd: string): Promise<string | null> {
  return new Promise((res) => {
    if (!/^[A-Za-z0-9._-]+$/.test(cmd)) return res(null)
    execFile(userShell(), ['-l', '-i', '-c', 'command -v "$1"', 'sh', cmd], { timeout: 8000 }, (err, stdout) => {
      const path = parseCommandV(stdout)
      res(err || !path ? null : path)
    })
  })
}

async function checkTools(): Promise<ToolStatus[]> {
  const editorCmd = store.get().settings.editorCmd
  const want: Pick<ToolStatus, 'id' | 'label' | 'cmd'>[] = [
    { id: 'git', label: 'git', cmd: 'git' },
    { id: 'claude', label: 'Claude Code', cmd: 'claude' },
    { id: 'editor', label: 'Editor', cmd: editorCmd }
  ]
  return Promise.all(
    want.map(async (t) => {
      const path = await resolveTool(t.cmd)
      return path ? { ...t, found: true, path } : { ...t, found: false, advice: adviceFor(t.id, t.cmd) }
    })
  )
}

function run(file: string, args: string[]): Promise<void> {
  return new Promise((res, rej) => execFile(file, args, (err, _o, stderr) => (err ? rej(new Error(stderr.trim() || err.message)) : res())))
}

function registerIpc(): void {
  handle('config:get', (): { config: Config; warning?: string } => ({ config: store.get(), warning: store.loadWarning }))

  handle('ui:setCollapsed', (id: string, collapsed: boolean) => {
    store.update((c) => {
      c.ui.collapsed[id] = collapsed
    })
  })

  const registerProject = (top: string): Project => {
    if (store.get().projects.some((p) => p.repoPath === top)) throw new Error('Project already added')
    const p: Project = { id: randomUUID(), name: top.split('/').pop() || top, repoPath: top }
    store.update((c) => c.projects.push(p))
    return p
  }
  /** The one folder `projects:initRepo` may initialise: picked in the native dialog, not a repository, set by `projects:add` only. */
  let pendingInitDir: string | null = null

  handle('projects:add', async (): Promise<AddProjectResult> => {
    pendingInitDir = null
    const r = await dialog.showOpenDialog(win!, { title: 'Choose a project folder', properties: ['openDirectory', 'createDirectory'] })
    if (r.canceled || !r.filePaths[0]) return null
    try {
      return { project: registerProject(realpathSync(await repoToplevel(r.filePaths[0]))) }
    } catch (e) {
      if (!(e instanceof GitError)) throw e
    }
    const dir = realpathSync(r.filePaths[0])
    if (dir === '/' || dir === realpathSync(homedir())) throw new Error('That is your home folder, not a project. Choose the project folder itself.')
    pendingInitDir = dir
    return { needsInit: dir }
  })

  // Only after the user confirmed in the renderer; the folder comes from `projects:add`, never from the renderer.
  handle('projects:initRepo', async (): Promise<Project> => {
    const dir = pendingInitDir
    pendingInitDir = null
    if (!dir) throw new Error('Choose the folder again')
    try {
      await repoToplevel(dir)
      throw new Error('That folder is already a git repository')
    } catch (e) {
      if (!(e instanceof GitError)) throw e
    }
    await initRepoWithCommit(dir)
    return registerProject(realpathSync(await repoToplevel(dir)))
  })

  handle('ui:setSidebarHidden', (hidden: boolean) => {
    store.update((c) => {
      c.ui.sidebarHidden = hidden === true
    })
  })

  handle('ui:setActive', async (projectId: string | null, path: string | null) => {
    if (projectId === null || path === null) {
      activeKey = null
      return
    }
    await knownWorktree(projectId, path)
    activeKey = worktreeKey(projectId, path)
  })

  handle('projects:setMuted', (id: string, muted: boolean) => {
    project(id)
    store.update((c) => {
      c.projects.find((p) => p.id === id)!.muted = muted === true
    })
    updateBadge()
  })

  handle('projects:setGroup', (id: string, group: string | null) => {
    project(id)
    const g = typeof group === 'string' ? group.trim().slice(0, 60) : ''
    store.update((c) => {
      const p = c.projects.find((x) => x.id === id)!
      if (g) p.group = g
      else delete p.group
    })
  })

  // Display names only (project name, worktree label, session label). Nothing on disk or in git is renamed.
  handle('projects:rename', (id: string, name: string) => {
    project(id)
    const v = validateLabel(name, true)
    if (!v.ok) throw new Error(v.error)
    store.update((c) => {
      c.projects.find((x) => x.id === id)!.name = v.value!
    })
  })

  handle('projects:setWorktreeName', async (id: string, path: string, name: string | null) => {
    await knownWorktree(id, path)
    const v = validateLabel(name)
    if (!v.ok) throw new Error(v.error)
    store.update((c) => {
      const p = c.projects.find((x) => x.id === id)!
      const m = { ...(p.worktreeNames ?? {}) }
      if (v.value) m[path] = v.value
      else delete m[path]
      if (Object.keys(m).length) p.worktreeNames = m
      else delete p.worktreeNames
    })
  })

  handle('projects:setSessionName', (id: string, sessionId: string, name: string | null) => {
    project(id)
    if (!isSessionId(sessionId)) throw new Error('Not a session id')
    const v = validateLabel(name)
    if (!v.ok) throw new Error(v.error)
    store.update((c) => {
      const p = c.projects.find((x) => x.id === id)!
      const m = { ...(p.sessionNames ?? {}) }
      if (v.value) m[sessionId] = v.value
      else delete m[sessionId]
      if (Object.keys(m).length) p.sessionNames = m
      else delete p.sessionNames
    })
  })

  handle('projects:remove', (id: string) => {
    const p = project(id)
    ptys.killForWorktree(p.repoPath)
    store.update((c) => {
      c.projects = c.projects.filter((x) => x.id !== id)
      delete c.ui.collapsed[id]
    })
  })

  handle('git:worktrees', (projectId: string) => listWorktrees(project(projectId).repoPath))
  handle('git:statuses', (projectId: string): Promise<Record<string, WorktreeGitStatus>> => repoStatuses(project(projectId).repoPath))
  handle('git:branches', (projectId: string): Promise<BranchInfo> => branchInfo(project(projectId).repoPath))

  /**
   * Rewrite the app-managed `<project>-all-worktrees.code-workspace` from git's current worktree list so VS Code
   * never points at a deleted folder and new worktrees show up. With `create` false it only refreshes a file that
   * already exists (used after add/remove). Best effort when not creating: never fails the git operation.
   */
  async function syncProjectWorkspace(p: Project, wts: Worktree[], create: boolean): Promise<string | null> {
    const base = p.name.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[^A-Za-z0-9]+/, '').slice(0, 40) || 'project'
    const nm = validateWorkspaceName(`${base}-all-worktrees`)
    if (!nm.ok) throw new Error(nm.error)
    const dir = wsDefaultDir()
    const target = join(dir, workspaceFileName(nm.value))
    try {
      if (!create && targetState(target) === 'missing') return null
      const folders = wts.map((w) => ({ path: w.path, name: w.branch ?? w.path.split('/').pop() ?? w.path }))
      const bad = validateFolders(folders)
      if (bad) throw new Error(bad)
      writeWorkspaceFile(dir, target, buildWorkspace(folders), true)
      return target
    } catch (e) {
      if (create) throw e
      return null
    }
  }

  const refreshProjectWorkspace = async (p: Project): Promise<void> => {
    const wts = (await listWorktrees(p.repoPath)).filter((w) => !w.prunable)
    if (wts.length > 0) await syncProjectWorkspace(p, wts, false)
  }

  handle('git:addWorktree', async (projectId: string, input: AddWorktreeInput): Promise<AddWorktreeResult> => {
    const p = project(projectId)
    const { copyEnv, ...gitInput } = input
    const path = await addWorktree({ repoPath: p.repoPath, ...gitInput, baseDir: store.get().settings.worktreeBaseDir })
    pendingPostCreate.add(path)
    await refreshProjectWorkspace(p)
    const result: AddWorktreeResult = { path, envCopied: [] }
    if (copyEnv === true) {
      try {
        // Source = the main checkout from git's own list; destination = the path git just created.
        const main = (await listWorktrees(p.repoPath)).find((w) => w.isMain)
        if (!main) throw new Error('main checkout not found')
        const r = copyIntoWorktree(main.path, path, p.copyPaths ?? DEFAULT_COPY_PATHS) // list comes from config here, never from the renderer
        result.envCopied = r.copied
        if (r.truncated) result.copyTruncated = true
      } catch (e) {
        result.envWarning = `Worktree created, but copying files from the main checkout failed: ${e instanceof Error ? e.message : String(e)}`
      }
    }
    return result
  })

  handle('git:removeWorktree', async (projectId: string, input: RemoveWorktreeInput) => {
    const { p } = await knownWorktree(projectId, input.path)
    const res = await removeWorktree({ repoPath: p.repoPath, ...input })
    ptys.killForWorktree(input.path)
    await refreshProjectWorkspace(p)
    return res
  })

  // Read-only listing of Claude's own session files for this exact worktree (never writes under ~/.claude).
  handle('claude:sessions', async (projectId: string, path: string): Promise<SessionMeta[]> => {
    const { wt } = await knownWorktree(projectId, path)
    return listSessions(wt.path, { baseDir: defaultSessionsDir() })
  })

  // Read-only: the newest Claude reply of this worktree, for the markdown "Reply" tab. Never writes; never logs text.
  handle('claude:latestReply', async (projectId: string, path: string): Promise<LatestReply | null> => {
    const { wt } = await knownWorktree(projectId, path)
    return latestReply(wt.path, defaultSessionsDir())
  })

  // The real `/context` breakdown of one session: runs the user's own `claude -p /context --resume <id> --no-session-persistence`
  // (read-only, nothing is saved, no model call), only when the user asks, and only for a session of this worktree. The text is
  // parsed in shared/contextReport.ts and never logged. Runs through the login shell like the tool checks, under the spawn cap.
  handle('claude:context', async (projectId: string, path: string, sessionId: string): Promise<ContextReport> => {
    const { wt } = await knownWorktree(projectId, path)
    if (!isSessionId(sessionId)) throw new Error('Not a session id')
    const known = await listSessions(wt.path, { baseDir: defaultSessionsDir() })
    if (!known.some((s) => s.id === sessionId)) throw new Error('That session does not belong to this worktree')
    const bin = await resolveTool('claude')
    if (!bin) throw new Error('Claude Code (claude) was not found: check Settings > tools')
    const out = await limited(
      () =>
        new Promise<string>((res, rej) =>
          execFile(userShell(), ['-l', '-i', '-c', 'exec "$@"', 'sh', bin, '-p', '/context', '--resume', sessionId, '--no-session-persistence'], { cwd: wt.path, timeout: 60_000, maxBuffer: 4 * 1024 * 1024 }, (err, stdout) =>
            err && !stdout ? rej(new Error('Claude could not report the context (is it signed in?)')) : res(stdout)
          )
        )
    )
    const report = parseContextReport(out)
    if (!report) throw new Error('Could not read the context report from Claude')
    return report
  })

  // Read-only: token use of the newest reply of the newest session (context size chip). Numbers only; never logs text.
  handle('claude:usage', async (projectId: string, path: string): Promise<SessionUsage | null> => {
    const { wt } = await knownWorktree(projectId, path)
    return latestUsage(wt.path, defaultSessionsDir())
  })

  handle('pty:create', async (input: CreatePtyInput) => {
    const { p, wt } = await knownWorktree(input.projectId, input.worktreePath)
    const launch = input.session
    let postCreateCommand: string | undefined
    if (input.postCreate === true) {
      if (input.kind !== 'shell') throw new Error('The post-create command runs in a shell tab')
      // Only for a worktree created in this app (and only once): never for an existing worktree.
      if (![...pendingPostCreate].some((c) => c === wt.path || safeReal(c) === wt.path)) throw new Error('Post-create commands only run for worktrees created in this app')
      const v = validatePostCreateCommand(p.postCreateCommand) // the command comes from stored config, never from the renderer
      if (!v.ok) throw new Error(v.error)
      postCreateCommand = v.value
      for (const c of [...pendingPostCreate]) if (c === wt.path || safeReal(c) === wt.path) pendingPostCreate.delete(c)
    }
    let groupArgs: string[] | undefined
    if (input.groupId !== undefined) {
      if (input.kind !== 'claude') throw new Error('Only Claude sessions can join a group')
      const g = store.get().groups.find((x) => x.id === input.groupId)
      const m = g?.members.find((x) => x.projectId === input.projectId && x.worktreePath === wt.path)
      if (!g || !m) throw new Error('This worktree is not a member of that group')
      groupArgs = groupLaunchArgs(groupFolder(g), g.name, m.role) // from config, never from the renderer
    }
    if (launch) {
      if (input.kind !== 'claude') throw new Error('Sessions only apply to Claude terminals')
      if (launch.mode === 'resume' && !isSessionId(launch.id)) throw new Error('Invalid session id')
      if (launch.mode !== 'new' && launch.mode !== 'continue' && launch.mode !== 'resume') throw new Error('Invalid session mode')
    }
    if (input.newSessionId !== undefined) {
      if (input.kind !== 'claude' || !isSessionId(input.newSessionId)) throw new Error('Invalid session id')
      if (launch && launch.mode !== 'new') throw new Error('A new session id cannot be combined with resume or continue')
    }
    const s = store.get().settings
    const id = ptys.spawn({
      cwd: wt.path,
      kind: input.kind,
      cols: input.cols,
      rows: input.rows,
      shell: userShell(),
      autoStartClaude: s.autoStartClaude,
      claudeArgs: s.claudeArgs,
      groupArgs,
      session: launch,
      newSessionId: input.newSessionId,
      postCreateCommand
    })
    status.add(id, { projectId: input.projectId, worktreePath: wt.path, kind: input.kind })
    return id
  })
  // High-frequency; fire-and-forget. Ids are random pty ids from pty:create; unknown ids are no-ops.
  ipcMain.on('pty:write', (_e, id: string, data: string) => {
    status.input(id)
    ptys.write(id, data)
  })
  ipcMain.on('pty:resize', (_e, id: string, cols: number, rows: number) => {
    status.resize(id)
    ptys.resize(id, cols, rows)
  })
  ipcMain.on('pty:kill', (_e, id: string) => {
    ptys.kill(id)
    status.remove(id) // tab closed by the user: forget it (an already-exited tab has no pty left to kill)
  })

  handle('editor:open', async (projectId: string, path: string) => {
    await knownWorktree(projectId, path)
    const cmd = store.get().settings.editorCmd
    const bin = await resolveTool(cmd)
    if (bin) await run(bin, [path])
    else await run('open', ['-a', 'Visual Studio Code', path]) // fallback when `code` isn't on PATH
  })

  // Which candidate file references from terminal output are real files inside this worktree (one call per hovered line).
  handle('link:check', async (projectId: string, path: string, candidates: string[]): Promise<boolean[]> => {
    const { wt } = await knownWorktree(projectId, path)
    if (!Array.isArray(candidates) || candidates.length > 50) throw new Error('Bad link candidates')
    return candidates.map((c) => resolveInsideWorktree(wt.path, c) !== null)
  })

  // Click on path[:line[:col]] -> `code -g file:line:col`. Rejects anything that is not a real file inside the worktree.
  handle('link:open', async (projectId: string, path: string, ref: { path: string; line?: number; col?: number }) => {
    const { wt } = await knownWorktree(projectId, path)
    const real = typeof ref?.path === 'string' ? resolveInsideWorktree(wt.path, ref.path) : null
    if (!real) throw new Error('That file is not inside this worktree')
    const num = (n: unknown) => (typeof n === 'number' && Number.isInteger(n) && n > 0 && n < 10_000_000 ? n : undefined)
    const target = gotoArg(real, num(ref.line), num(ref.line) ? num(ref.col) : undefined)
    const bin = await resolveTool(store.get().settings.editorCmd)
    if (bin) await run(bin, ['-g', target])
    else await run('open', ['-a', 'Visual Studio Code', real]) // fallback: opens the file (no line) when `code` isn't on PATH
  })

  // Files pane editor: read and save one existing file inside the worktree (containment + atomic + stale-save check in editFile.ts).
  handle('files:read', async (projectId: string, path: string, rel: string) => {
    const { wt } = await knownWorktree(projectId, path)
    return readWorktreeFile(wt.path, rel)
  })
  handle('files:write', async (projectId: string, path: string, rel: string, content: string, mtimeMs: number, force?: boolean) => {
    const { wt } = await knownWorktree(projectId, path)
    return writeWorktreeFile(wt.path, rel, content, mtimeMs, force === true)
  })

  handle('settings:save', (patch: unknown): Settings => {
    const { value, errors } = sanitizeSettings(patch, store.get().settings)
    const msgs = Object.entries(errors).map(([k, m]) => `${k}: ${m}`)
    if (msgs.length) throw new Error(`Settings not saved.\n${msgs.join('\n')}`)
    store.update((c) => {
      c.settings = value
    })
    updateBadge() // notifyEnabled/muting may have changed
    return value
  })

  // ---- Groups: one feature across several repos. The group folder lives in the app's data dir (never in a repo); sessions only
  // ever get that folder. The scope reference folder is read by the app alone (import), never handed to a session.
  const dataDir = () => app.getPath('userData')
  const groupOf = (id: string): Group => {
    const g = store.get().groups.find((x) => x.id === id)
    if (!g) throw new Error('Unknown group')
    return g
  }
  const groupFolder = (g: Group) => groupDirOf(dataDir(), g.slug)

  /** Members must be worktrees of known projects (from git's own list); roles are display labels. */
  const checkMembers = async (input: unknown): Promise<GroupMember[]> => {
    if (!Array.isArray(input) || input.length < 1 || input.length > 4) throw new Error('A group needs 1 to 4 worktrees')
    const out: GroupMember[] = []
    for (const m of input as Partial<GroupMember>[]) {
      if (typeof m?.projectId !== 'string' || typeof m?.worktreePath !== 'string') throw new Error('Invalid member')
      const role = validateLabel(m.role, true)
      if (!role.ok) throw new Error(`Role: ${role.error}`)
      await knownWorktree(m.projectId, m.worktreePath)
      if (out.some((o) => o.projectId === m.projectId && o.worktreePath === m.worktreePath)) throw new Error('The same worktree is listed twice')
      out.push({ projectId: m.projectId, worktreePath: m.worktreePath, role: role.value! })
    }
    return out
  }
  const rolesOf = async (members: GroupMember[]): Promise<RoleLine[]> => {
    const cache = new Map<string, Worktree[]>()
    const lines: RoleLine[] = []
    for (const m of members) {
      const p = store.get().projects.find((x) => x.id === m.projectId)
      if (!p) continue
      if (!cache.has(p.id)) cache.set(p.id, await listWorktrees(p.repoPath).catch(() => []))
      const wt = cache.get(p.id)!.find((w) => w.path === m.worktreePath)
      lines.push({ role: m.role, label: `${p.name} / ${p.worktreeNames?.[m.worktreePath] ?? wt?.branch ?? m.worktreePath.split('/').pop()}`, path: m.worktreePath })
    }
    return lines
  }

  handle('groups:create', async (input: { name: string; members: GroupMember[] }): Promise<Group> => {
    const name = validateLabel(input?.name, true)
    if (!name.ok) throw new Error(name.error)
    const members = await checkMembers(input.members)
    // Avoid folders already on disk too (a group removed with "keep the folder" must not be silently reused).
    const onDisk = existsSync(groupsRoot(dataDir())) ? readdirSync(groupsRoot(dataDir())) : []
    const slug = uniqueSlug(name.value!, [...store.get().groups.map((g) => g.slug), ...onDisk])
    const g: Group = { id: randomUUID(), name: name.value!, slug, members, createdAt: Date.now() }
    scaffoldGroupFolder(groupDirOf(dataDir(), slug), g.name, await rolesOf(members))
    store.update((c) => {
      c.groups.push(g)
    })
    return g
  })

  handle('groups:update', async (id: string, input: { name: string; members: GroupMember[] }): Promise<Group> => {
    const g = groupOf(id)
    const name = validateLabel(input?.name, true)
    if (!name.ok) throw new Error(name.error)
    const members = await checkMembers(input.members)
    scaffoldGroupFolder(groupFolder(g), name.value!, [])
    writeGroupDoc(groupFolder(g), name.value!, await rolesOf(members))
    return store.update((c) => {
      const x = c.groups.find((y) => y.id === id)!
      x.name = name.value!
      x.members = members
    }).groups.find((y) => y.id === id)!
  })

  // Removing a group forgets it; the folder is only deleted when asked (it may hold the only copy of the ADRs).
  // Saved workspaces (screen layouts). Main is the authority: the payload is re-validated, ids and times are set here, and a name
  // that already exists is overwritten. Nothing in a workspace runs anything; opening a tab goes through pty:create's own checks.
  handle('workspaces:save', (input: unknown): SavedWorkspace => {
    const body = input && typeof input === 'object' && !Array.isArray(input) ? (input as Record<string, unknown>) : {}
    const name = typeof body.name === 'string' ? body.name.trim().toLowerCase() : ''
    const same = store.get().workspaces.find((w) => w.name.toLowerCase() === name)
    const r = validateWorkspace({ ...body, id: same?.id ?? randomUUID(), savedAt: Date.now() }, new Set(store.get().projects.map((p) => p.id)))
    if (!r.ok) throw new Error(r.error)
    if (!same && store.get().workspaces.length >= MAX_WORKSPACES) throw new Error(`At most ${MAX_WORKSPACES} workspaces: delete one first`)
    store.update((c) => {
      c.workspaces = same ? c.workspaces.map((w) => (w.id === same.id ? r.value : w)) : [...c.workspaces, r.value]
    })
    return r.value
  })

  handle('workspaces:delete', (id: string) => {
    store.update((c) => {
      c.workspaces = c.workspaces.filter((w) => w.id !== id)
    })
  })

  handle('groups:remove', (id: string, deleteFolder: boolean) => {
    const g = groupOf(id)
    if (deleteFolder === true) removeGroupFolder(dataDir(), g.slug)
    store.update((c) => {
      c.groups = c.groups.filter((x) => x.id !== id)
    })
  })

  handle('groups:chooseReference', async (id: string): Promise<Group> => {
    const g = groupOf(id)
    const r = await dialog.showOpenDialog(win!, { title: 'Folder that holds the original scope (read only)', properties: ['openDirectory'] })
    if (r.canceled || !r.filePaths[0]) return g
    const real = realpathSync(r.filePaths[0])
    return store.update((c) => {
      const x = c.groups.find((y) => y.id === id)!
      if (x.referenceDir !== real) delete x.scopeEntries // entries are relative to the old folder
      x.referenceDir = real
    }).groups.find((y) => y.id === id)!
  })

  handle('groups:pickScope', async (id: string): Promise<Group> => {
    const g = groupOf(id)
    if (!g.referenceDir) throw new Error('Choose the scope folder first')
    const realRoot = realpathSync(g.referenceDir)
    const r = await dialog.showOpenDialog(win!, { title: 'Add scope files (feature file, task files...)', defaultPath: realRoot, properties: ['openFile', 'multiSelections'], filters: [{ name: 'Markdown', extensions: ['md'] }] })
    if (r.canceled || r.filePaths.length === 0) return g
    const rels: string[] = []
    const refused: string[] = []
    for (const f of r.filePaths) {
      const real = safeReal(f)
      if (real && isInside(realRoot, real) && /\.md$/i.test(real)) rels.push(real.slice(realRoot.length + 1).split(sep).join('/'))
      else refused.push(f.split('/').pop() ?? f)
    }
    if (rels.length === 0) throw new Error(`Those files are not .md files inside the scope folder: ${refused.join(', ')}`)
    return store.update((c) => {
      const x = c.groups.find((y) => y.id === id)!
      x.scopeEntries = [...new Set([...(x.scopeEntries ?? []), ...rels])]
    }).groups.find((y) => y.id === id)!
  })

  handle('groups:removeScopeEntry', (id: string, rel: string): Group => {
    groupOf(id)
    return store.update((c) => {
      const x = c.groups.find((y) => y.id === id)!
      x.scopeEntries = (x.scopeEntries ?? []).filter((e) => e !== rel)
      if (!x.scopeEntries.length) delete x.scopeEntries
    }).groups.find((y) => y.id === id)!
  })

  handle('groups:importScope', (id: string): ImportResult => {
    const g = groupOf(id)
    if (!g.referenceDir) throw new Error('Choose the scope folder first')
    if (!g.scopeEntries?.length) throw new Error('Add at least one scope file first')
    return importScope({ referenceDir: g.referenceDir, entries: g.scopeEntries, groupDir: groupFolder(g), groupName: g.name })
  })

  handle('groups:scopeStatus', (id: string): ScopeStatus | null => {
    const g = groupOf(id)
    return scopeStatus({ referenceDir: g.referenceDir, groupDir: groupFolder(g) })
  })

  // The text for a handoff button. Built here from the group's config (folder, roles); the renderer only puts it in a session's
  // input box (never sends it) and only for a member that is open.
  handle('groups:prompt', (id: string, action: string, fromWorktreePath: string, toWorktreePath?: string): GroupPromptResult => {
    const g = groupOf(id)
    if (!isPromptAction(action)) throw new Error('Unknown action')
    const from = g.members.find((m) => m.worktreePath === fromWorktreePath)
    if (!from) throw new Error('The current worktree is not a member of this group')
    let to = from
    if (OTHER_ACTIONS.includes(action)) {
      const t = g.members.find((m) => m.worktreePath === toWorktreePath)
      if (!t || t === from) throw new Error('Choose another member of the group')
      to = t
    }
    return { text: buildGroupPrompt({ action, dir: groupFolder(g), groupName: g.name, fromRole: from.role, toRole: to.role }), target: to }
  })

  // "Keep the ADRs": the one thing meant to outlive a group. The destination is chosen in a native dialog; nothing is overwritten.
  handle('groups:keepAdrs', async (id: string): Promise<{ dir: string; copied: string[]; skipped: string[] } | null> => {
    const g = groupOf(id)
    const r = await dialog.showOpenDialog(win!, { title: 'Where should the ADRs go?', properties: ['openDirectory', 'createDirectory'] })
    if (r.canceled || !r.filePaths[0]) return null
    const dest = realpathSync(r.filePaths[0])
    return { dir: dest, ...copyAdrs(groupFolder(g), dest) }
  })

  // Group files pane: only files inside this group's own folder (see groups/files.ts); the renderer sends a group id and a relative path.
  handle('groups:files', (id: string) => listGroupFiles(groupFolder(groupOf(id))))
  handle('groups:fileRead', (id: string, rel: string) => readGroupFile(groupFolder(groupOf(id)), rel))
  handle('groups:fileWrite', (id: string, rel: string, content: string, mtimeMs: number, force?: boolean) =>
    writeGroupFile(groupFolder(groupOf(id)), rel, content, Number(mtimeMs), force === true)
  )
  handle('groups:fileCreate', (id: string, rel: string, content?: string) => createGroupFile(groupFolder(groupOf(id)), rel, content))
  handle('groups:fileDelete', (id: string, rel: string) => deleteGroupFile(groupFolder(groupOf(id)), rel))

  handle('groups:open', async (id: string, target: 'finder' | 'editor') => {
    const dir = groupFolder(groupOf(id))
    if (target === 'finder') {
      const err = await shell.openPath(dir)
      if (err) throw new Error(err)
      return
    }
    const bin = await resolveTool(store.get().settings.editorCmd)
    await (bin ? run(bin, [dir]) : run('open', ['-a', 'Visual Studio Code', dir]))
  })

  // Read-only diff pane. Everything is computed in main; `diff:file` serves only a file that is in the worktree's current
  // change list (recomputed here), never a path taken from the renderer as-is.
  const diffMode = (m: unknown): DiffMode => {
    if (m !== 'changes' && m !== 'branch') throw new Error('Unknown diff mode')
    return m
  }
  handle('diff:summary', async (projectId: string, path: string, mode: DiffMode): Promise<DiffSummary> => {
    const { p, wt } = await knownWorktree(projectId, path)
    return diffSummary(wt.path, p.repoPath, diffMode(mode))
  })
  handle('diff:file', async (projectId: string, path: string, mode: DiffMode, file: string): Promise<FileDiff> => {
    const { p, wt } = await knownWorktree(projectId, path)
    const m = diffMode(mode)
    const entry = (await diffSummary(wt.path, p.repoPath, m)).files.find((f) => f.path === file)
    if (!entry) throw new Error('That file is no longer changed in this worktree')
    return fileDiff(wt.path, p.repoPath, m, entry)
  })

  // Read-only file list for the Files tab (git ls-files, no node_modules/ignored). Opening a file goes through link:open.
  handle('files:list', async (projectId: string, path: string): Promise<FileList> => {
    const { p, wt } = await knownWorktree(projectId, path)
    return listFiles(wt.path, p.repoPath)
  })

  // Dev servers per worktree: passive detection (lsof listeners whose cwd is inside the worktree). Read-only; the two
  // actions below re-scan first and only touch a port/pid that is currently attributed to that exact worktree.
  handle('servers:list', async (projectId: string, fresh?: boolean): Promise<Record<string, ServerInfo[]>> => {
    const p = project(projectId)
    const wts = (await listWorktrees(p.repoPath)).filter((w) => !w.prunable)
    return serversByWorktree(wts.map((w) => w.path), fresh === true) // `fresh`: the Servers dialog (open/refresh) skips the short cache
  })

  const attributedServer = async (projectId: string, path: string, match: (s: ServerInfo) => boolean): Promise<ServerInfo> => {
    const { wt } = await knownWorktree(projectId, path)
    const found = (await serversByWorktree([wt.path], true))[wt.path]?.find(match)
    if (!found) throw new Error('That server is no longer running in this worktree')
    return found
  }

  handle('servers:open', async (projectId: string, path: string, port: number) => {
    if (!Number.isInteger(port)) throw new Error('Invalid port')
    const s = await attributedServer(projectId, path, (x) => x.port === port)
    await shell.openExternal(`http://localhost:${s.port}`)
  })

  handle('servers:stop', async (projectId: string, path: string, pid: number) => {
    if (!Number.isInteger(pid) || pid <= 1) throw new Error('Invalid process id')
    const s = await attributedServer(projectId, path, (x) => x.pid === pid)
    process.kill(s.pid, 'SIGTERM') // polite stop; the user can run it again
  })

  // Read-only: untracked/ignored top-level names of the main checkout, offered as "copy into new worktrees" suggestions.
  handle('worktree:copyCandidates', async (projectId: string) => {
    const p = project(projectId)
    const main = (await listWorktrees(p.repoPath)).find((w) => w.isMain)
    if (!main) throw new Error('main checkout not found')
    return copyCandidates(main.path)
  })

  handle('projects:setSetup', (id: string, input: { postCreateCommand: string | null; copyEnv: boolean; copyPaths?: string[] }) => {
    project(id)
    const v = validatePostCreateCommand(input?.postCreateCommand)
    if (!v.ok) throw new Error(v.error)
    const cp = input?.copyPaths === undefined ? undefined : validateCopyPatterns(input.copyPaths)
    if (cp && !cp.ok) throw new Error(cp.error)
    store.update((c) => {
      const p = c.projects.find((x) => x.id === id)!
      if (v.value) p.postCreateCommand = v.value
      else delete p.postCreateCommand
      if (input.copyEnv === true) p.copyEnv = true
      else delete p.copyEnv
      if (cp?.ok) {
        if (cp.value.join('\n') === DEFAULT_COPY_PATHS.join('\n')) delete p.copyPaths
        else p.copyPaths = cp.value
      }
    })
  })


  // ---- Status hooks installer (opt-in). Writes only `<worktree>/.claude/settings.local.json`, only after the
  // user reviewed this exact diff (digest-checked), merging with what is there. Never `~/.claude`. ----
  const hooksMode = (m: unknown): HooksMode => {
    if (m !== 'install' && m !== 'remove') throw new Error('Bad hooks mode')
    return m
  }

  handle('hooks:preview', async (projectId: string, modeArg: HooksMode): Promise<HooksPreview> => {
    const mode = hooksMode(modeArg)
    const p = project(projectId)
    const hp = hookPaths(app.getPath('userData'))
    const wts = (await listWorktrees(p.repoPath)).filter((w) => !w.prunable)
    const items: HooksPreviewItem[] = await Promise.all(
      wts.map(async (wt): Promise<HooksPreviewItem> => {
        const base = { path: wt.path, label: wt.branch ?? wt.path.split('/').pop() ?? wt.path, isMain: wt.isMain, settingsFile: `${wt.path}/${SETTINGS_REL_PATH}` }
        try {
          if (!safeReal(wt.path)) throw new Error('The folder does not exist')
          const text = readSettingsFile(wt.path)
          const plan = mode === 'install' ? planInstall(text, hp.script) : planRemove(text)
          const state = hookState(text)
          if (!plan.ok) return { ...base, state, changed: false, diff: '', summary: '', digest: digest(text), error: plan.error, gitIgnored: null }
          const gitIgnored = mode === 'install' && plan.changed && text === null ? await isPathIgnored(wt.path, SETTINGS_REL_PATH) : null
          return { ...base, state, changed: plan.changed, diff: plan.diff, summary: plan.summary, digest: digest(text), gitIgnored }
        } catch (e) {
          return { ...base, state: 'none', changed: false, diff: '', summary: '', digest: '', error: e instanceof Error ? e.message : String(e), gitIgnored: null }
        }
      })
    )
    return { mode, scriptPath: hp.script, scriptText: hookScript(hp.events), eventsPath: hp.events, events: [...HOOK_EVENTS], items }
  })

  handle('hooks:apply', async (projectId: string, modeArg: HooksMode, requested: { path: string; digest: string }[]): Promise<HooksApplyResult> => {
    const mode = hooksMode(modeArg)
    if (!Array.isArray(requested) || requested.length === 0 || requested.length > 64) throw new Error('Nothing selected')
    const hp = hookPaths(app.getPath('userData'))
    const res: HooksApplyResult = { written: [], unchanged: [], errors: [] }
    let scriptReady = false
    for (const it of requested) {
      try {
        const { wt } = await knownWorktree(projectId, String(it?.path)) // path must be in git's list for this project
        const text = readSettingsFile(wt.path)
        if (digest(text) !== it.digest) throw new Error('The settings file changed since you reviewed it. Open the dialog again to review the new diff.')
        const plan = mode === 'install' ? planInstall(text, hp.script) : planRemove(text)
        if (!plan.ok) throw new Error(plan.error)
        if (!plan.changed) {
          res.unchanged.push(wt.path)
          continue
        }
        if (mode === 'install' && !scriptReady) {
          ensureHookScript(hp) // the script lives in the app's own data dir
          scriptReady = true
        }
        writeSettingsFile(wt.path, plan.after)
        res.written.push(wt.path)
      } catch (e) {
        res.errors.push({ path: String(it?.path), error: e instanceof Error ? e.message : String(e) })
      }
    }
    return res
  })

  // ---- .code-workspace generation. Folder paths come from git's list (never the renderer); the file goes to
  // the app's own folder or a folder the user picked with the native dialog, and is never overwritten silently. ----
  const wsDefaultDir = () => defaultWorkspaceDir(app.getPath('userData'))

  async function resolveWorkspace(input: WorkspaceInput) {
    const nm = validateWorkspaceName(input?.name)
    if (!nm.ok) throw new Error(nm.error)
    if (!Array.isArray(input.selection)) throw new Error('Choose at least two worktrees')
    const folders: { path: string; name: string }[] = []
    for (const sel of input.selection) {
      const { p, wt } = await knownWorktree(String(sel?.projectId), String(sel?.path))
      folders.push({ path: wt.path, name: `${p.name} / ${wt.branch ?? wt.path.split('/').pop()}` })
    }
    const bad = validateFolders(folders)
    if (bad) throw new Error(bad)
    const isDefaultDir = input.dir === undefined || input.dir === wsDefaultDir()
    const dir = isDefaultDir ? wsDefaultDir() : input.dir!
    if (!isDefaultDir && !approvedWorkspaceDirs.has(dir)) throw new Error('Choose the folder with the "Choose folder…" button')
    const target = join(dir, workspaceFileName(nm.value))
    return { folders, dir, isDefaultDir, target }
  }

  handle('workspace:chooseDir', async (): Promise<string | null> => {
    const r = await dialog.showOpenDialog(win!, { title: 'Folder for the .code-workspace file', properties: ['openDirectory', 'createDirectory'] })
    if (r.canceled || !r.filePaths[0]) return null
    const real = realpathSync(r.filePaths[0])
    approvedWorkspaceDirs.add(real)
    return real
  })

  handle('workspace:preview', async (input: WorkspaceInput): Promise<WorkspacePreview> => {
    const { folders, dir, isDefaultDir, target } = await resolveWorkspace(input)
    return { target, dir, isDefaultDir, exists: targetState(target) === 'file', content: buildWorkspace(folders), folders }
  })

  handle('workspace:write', async (input: WorkspaceInput, overwrite: boolean): Promise<{ target: string }> => {
    const { folders, dir, target } = await resolveWorkspace(input)
    writeWorkspaceFile(dir, target, buildWorkspace(folders), overwrite === true)
    return { target }
  })

  // Open an already-written workspace in the editor: the path is recomputed here from validated inputs, never taken from the renderer.
  handle('workspace:open', async (input: WorkspaceInput) => {
    const { target } = await resolveWorkspace(input)
    if (targetState(target) !== 'file') throw new Error('Write the workspace file first')
    const bin = await resolveTool(store.get().settings.editorCmd)
    if (bin) await run(bin, [target])
    else await run('open', ['-a', 'Visual Studio Code', target])
  })

  // "Open the whole project in VS Code": one window with every worktree of the project as a folder. The folder list
  // comes from git's own list; the file is app-managed (fixed name derived from the project name, in the app's own
  // folder, never in a repo) so it is rewritten atomically each time to follow added/removed worktrees.
  handle('editor:openProject', async (projectId: string) => {
    const p = project(projectId)
    const wts = (await listWorktrees(p.repoPath)).filter((w) => !w.prunable)
    if (wts.length === 0) throw new Error('This project has no worktrees')
    const bin = await resolveTool(store.get().settings.editorCmd)
    const open = (target: string) => (bin ? run(bin, [target]) : run('open', ['-a', 'Visual Studio Code', target]))
    if (wts.length === 1) return open(wts[0].path)
    const target = await syncProjectWorkspace(p, wts, true)
    if (!target) throw new Error('Could not write the project workspace file')
    await open(target)
  })

  handle('tools:check', () => checkTools())

  handle('shell:reveal', async (projectId: string, path: string) => {
    await knownWorktree(projectId, path)
    shell.showItemInFolder(path)
  })
}

// ---- Hook events -> status. Events are untrusted DATA from a file: each one is matched to a terminal this app
// created (pty id), its worktree must equal that terminal's worktree and still be a known worktree of its
// project (knownWorktree). Anything else is dropped. An event can only ever nudge a status; it runs nothing. ----
const hookKnownUntil = new Map<string, number>()
let hookChain: Promise<void> = Promise.resolve()

async function applyHookEvent(ev: HookEvent): Promise<void> {
  const meta = status.meta(ev.ptyId)
  if (!meta || meta.kind !== 'claude') return
  const same = ev.worktree === meta.worktreePath || (safeReal(ev.worktree) !== null && safeReal(ev.worktree) === safeReal(meta.worktreePath))
  if (!same) return
  if ((hookKnownUntil.get(ev.ptyId) ?? 0) < Date.now()) {
    await knownWorktree(meta.projectId, meta.worktreePath) // throws if no longer in `git worktree list`
    hookKnownUntil.set(ev.ptyId, Date.now() + 60_000)
  }
  if (status.meta(ev.ptyId)) status.hookEvent(ev.ptyId, ev.event, ev.notificationType)
}

function onHookEvents(events: HookEvent[]): void {
  for (const ev of events) {
    // Serialized so events are applied in order even when a validation awaits git.
    hookChain = hookChain.then(() => applyHookEvent(ev)).catch(() => undefined)
  }
}

function updateBadge(): void {
  const muted = new Set(store.get().projects.filter((p) => p.muted).map((p) => p.id))
  notifier.setBadge(needsInputCount(lastWorktreeStatus, muted))
  if (E2E_BACKGROUND) return
  const projects = store.get().projects
  const waiting: WaitingItem[] = []
  for (const [k, s] of Object.entries(lastWorktreeStatus)) {
    if (s !== 'needs-input') continue
    const [projectId, ...rest] = k.split('::')
    const path = rest.join('::')
    const p = projects.find((x) => x.id === projectId)
    if (!p || muted.has(projectId)) continue
    waiting.push({ projectId, path, label: `${p.name} / ${path.split('/').pop() || path}` })
  }
  tray.update(waiting)
}

function buildMenu(): void {
  // Our shortcuts are handled in the renderer (so they work while xterm has focus and Cmd+W
  // closes a tab, not the window). The menu items only display them: registerAccelerator=false.
  const item = (label: string, action: string, accelerator: string): Electron.MenuItemConstructorOptions => ({
    label,
    accelerator,
    registerAccelerator: false,
    click: () => send('app:action', action)
  })
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: app.name,
        submenu: [
          { role: 'about' },
          { type: 'separator' },
          item('Settings…', 'open-settings', 'CmdOrCtrl+,'),
          { type: 'separator' },
          { role: 'services' },
          { type: 'separator' },
          { role: 'hide' },
          { role: 'hideOthers' },
          { role: 'unhide' },
          { type: 'separator' },
          { role: 'quit' }
        ]
      },
      {
        label: 'File',
        submenu: [
          item('New Worktree…', 'new-worktree', 'CmdOrCtrl+N'),
          item('New Shell Tab', 'new-shell', 'CmdOrCtrl+T'),
          item('New Claude Session', 'new-claude', 'CmdOrCtrl+Shift+T'),
          item('Edit Group Files', 'group-files', 'CmdOrCtrl+Shift+G'),
          item('Close Tab', 'close-tab', 'CmdOrCtrl+W'),
          { type: 'separator' },
          item('Open in VS Code', 'open-editor', 'CmdOrCtrl+Shift+O')
        ]
      },
      { role: 'editMenu' },
      {
        label: 'View',
        submenu: [
          item('Quick Switcher…', 'quick-switch', 'CmdOrCtrl+P'),
          item('Toggle Sidebar', 'toggle-sidebar', 'CmdOrCtrl+B'),
          item('Split Right / Close Pane', 'toggle-split', 'CmdOrCtrl+\\'),
          item('Split Down', 'split-down', 'CmdOrCtrl+Shift+\\'),
          item('Next Session Needing Input', 'next-attention', 'CmdOrCtrl+J'),
          { type: 'separator' },
          item('Previous Worktree', 'prev-worktree', 'CmdOrCtrl+Shift+['),
          item('Next Worktree', 'next-worktree', 'CmdOrCtrl+Shift+]'),
          { type: 'separator' },
          { role: 'reload' },
          { role: 'toggleDevTools' }
        ]
      },
      { role: 'windowMenu' }
    ])
  )
}

// Test-only (set by e2e/harness.mjs): run without ever showing, focusing or activating a window, so automated runs do not
// steal focus from whatever the developer is doing. Not a user setting.
const E2E_BACKGROUND = process.env.FANOUT_E2E_BG === '1'

function createWindow(): void {
  win = new BrowserWindow({
    show: !E2E_BACKGROUND,
    width: 1400,
    height: 900,
    minWidth: 640,
    minHeight: 500,
    backgroundColor: '#101514',
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 14, y: 14 },
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: !E2E_BACKGROUND // a hidden window must keep running timers at full speed under test
    }
  })
  // No remote content: block navigation and new windows; open external links in the browser.
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('http://localhost')) e.preventDefault()
  })
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  win.on('focus', () => send('app:focus'))
  win.on('blur', () => send('app:blur'))
  if (process.env.ELECTRON_RENDERER_URL) void win.loadURL(process.env.ELECTRON_RENDERER_URL)
  else void win.loadFile(join(__dirname, '../renderer/index.html'))
}

void app.whenReady().then(() => {
  if (E2E_BACKGROUND) app.dock?.hide() // no Dock icon, no bounce, no app activation
  store = new ConfigStore(app.getPath('userData'))
  notifier = new Notifier(
    () => win,
    (projectId, path) => send('notify:focus', projectId, path)
  )
  tray = new TrayIcon(
    () => win,
    (projectId, path) => send('notify:focus', projectId, path)
  )
  status = new StatusService(
    () => store.get().settings,
    (snap) => {
      lastWorktreeStatus = snap.worktree
      send('status:update', snap)
      updateBadge()
    },
    (changes) => {
      for (const c of changes) {
        if (!c.notify) continue
        const p = store.get().projects.find((x) => x.id === c.meta.projectId)
        if (!p) continue
        const key = worktreeKey(p.id, c.meta.worktreePath)
        if (!shouldNotify({ enabled: store.get().settings.notifyEnabled, muted: !!p.muted, windowFocused: !!win?.isFocused(), activeKey, key })) continue
        const label = c.meta.worktreePath.split('/').pop() || c.meta.worktreePath
        notifier.notify(c.notify, p.id, c.meta.worktreePath, p.name, label)
      }
    }
  )
  // One IPC message per terminal per ~8ms instead of one per pty read (smoother under heavy output).
  const batcher = createBatcher((id, data) => send('pty:data', id, data))
  ptys = new PtyManager(
    (id, data) => {
      status.output(id, data)
      batcher.push(id, data)
    },
    (id, code, requested) => {
      batcher.flush(id)
      if (requested) status.remove(id)
      else status.exit(id)
      send('pty:exit', id, code)
    }
  )
  registerIpc()
  hookWatcher = new EventsWatcher(hookPaths(app.getPath('userData')), onHookEvents)
  hookWatcher.start()
  buildMenu()
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => app.quit())
// Quit: hang up every pty, wait (bounded, ~2s) for them to really exit, SIGKILL stragglers, then quit for real.
// node-pty joins one waitpid thread per pty at teardown, so a child that never dies would hang the quit.
let quitting = false
app.on('before-quit', (e) => {
  status?.dispose()
  hookWatcher?.stop()
  if (quitting || !ptys || ptys.count() === 0) return
  e.preventDefault()
  quitting = true
  // Bounded quit: after the terminals have ended, Electron's own teardown has (intermittently, seen with group sessions) failed to exit
  // although nothing is left to wait for, with the main thread stuck in native code (so a JS timer cannot help). A detached helper
  // outside this process ends it 4s later if it is still here; if the app exited normally the kill hits nothing. Config writes are
  // atomic and already done. Root cause not found; this only bounds the delay.
  void ptys.shutdown().finally(() => {
    try {
      spawn('/bin/sh', ['-c', 'sleep 4; kill -9 "$1" 2>/dev/null', 'sh', String(process.pid)], { detached: true, stdio: 'ignore' }).unref()
    } catch {
      /* best effort */
    }
    app.quit()
  })
})
process.on('exit', () => ptys?.killAll())
