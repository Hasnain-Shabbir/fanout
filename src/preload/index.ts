import type { FlowView } from '../shared/flows'
import { contextBridge, ipcRenderer } from 'electron'
import type { ReplaceResult, SearchQuery, SearchResult } from '../shared/search'
import type { CleanupList, CleanupOutcome, CleanupTarget } from '../shared/cleanup'
import type { ToolStatus } from '../shared/tools'
import type { ChatAnswer, ChatEvent, ChatMenu, ChatMode, ChatResumed } from '../shared/chat'
import type { ChatAllow, ChatAllowKind } from '../shared/chatAllow'
import type { ChatImage } from '../shared/chatImages'
import type { SpeechEvent } from '../shared/speech'
import type { LimitState } from '../shared/limits'
import type { ContextReport } from '../shared/contextReport'
import type { AddProjectResult, AddWorktreeInput, AddWorktreeResult, BranchInfo, Config, CreatePtyInput, HooksApplyResult, HooksMode, HooksPreview, Project, WorkspaceInput, WorkspacePreview, DiffMode, DiffSummary, FileDiff, LastSession, ReviewSummary, Group, GroupMember, GroupPromptResult, ScopeImportResult, ScopeStatusInfo, RemoveWorktreeInput, LatestReply, FileList, SavedWorkspace, SessionUsage, ServerInfo, SessionMeta, Settings, StatusSnapshot, Worktree, WorktreeGitStatus } from '../shared/types'
import type { UpdateResult } from '../main/update/check'
import type { GroupFileContent, GroupFileEntry } from '../shared/groupFiles'
import type { NotifyTestResult } from '../shared/notifications'
import type { NameConflict } from '../shared/worktreeName'
import type { SpaceInput } from '../shared/spaces'

type Result<T> = { ok: true; value: T } | { ok: false; error: string }

async function call<T>(channel: string, ...args: unknown[]): Promise<T> {
  const r = (await ipcRenderer.invoke(channel, ...args)) as Result<T>
  if (!r.ok) throw new Error(r.error)
  return r.value
}

function on<A extends unknown[]>(channel: string, cb: (...a: A) => void): () => void {
  const h = (_: unknown, ...a: unknown[]) => cb(...(a as A))
  ipcRenderer.on(channel, h)
  return () => {
    ipcRenderer.removeListener(channel, h)
  }
}

const dataHandlers = new Map<string, (data: string) => void>()

const api = {
  getConfig: () => call<{ config: Config; warning?: string }>('config:get'),
  setCollapsed: (id: string, collapsed: boolean) => call<void>('ui:setCollapsed', id, collapsed),
  addProject: () => call<AddProjectResult>('projects:add'),
  initRepo: () => call<Project>('projects:initRepo'),
  saveSpace: (id: string | null, input: SpaceInput, projectIds: string[]) => call<string>('spaces:save', id, input, projectIds),
  removeSpace: (id: string) => call<void>('spaces:remove', id),
  assignSpace: (projectId: string, spaceId: string | null) => call<void>('spaces:assign', projectId, spaceId),
  pickSpacePicture: () => call<string | null>('spaces:pickPicture'),
  setSpace: (id: string | null) => call<void>('ui:setSpace', id),
  setSidebarHidden: (hidden: boolean) => call<void>('ui:setSidebarHidden', hidden),
  setActive: (projectId: string | null, path: string | null) => call<void>('ui:setActive', projectId, path),
  setMuted: (id: string, muted: boolean) => call<void>('projects:setMuted', id, muted),
  renameProject: (id: string, name: string) => call<void>('projects:rename', id, name),
  setWorktreeName: (id: string, path: string, name: string | null) => call<void>('projects:setWorktreeName', id, path, name),
  setSessionName: (id: string, sessionId: string, name: string | null) => call<void>('projects:setSessionName', id, sessionId, name),
  setGroup: (id: string, group: string | null) => call<void>('projects:setGroup', id, group),
  gitStatuses: (projectId: string) => call<Record<string, WorktreeGitStatus>>('git:statuses', projectId),
  onStatus: (cb: (s: StatusSnapshot) => void) => on<[StatusSnapshot]>('status:update', cb),
  onNotifyFocus: (cb: (projectId: string, path: string) => void) => on<[string, string]>('notify:focus', cb),
  onAction: (cb: (action: string) => void) => on<[string]>('app:action', cb),
  onBlur: (cb: () => void) => on<[]>('app:blur', cb),
  removeProject: (id: string) => call<void>('projects:remove', id),
  listWorktrees: (projectId: string) => call<Worktree[]>('git:worktrees', projectId),
  listBranches: (projectId: string) => call<BranchInfo>('git:branches', projectId),
  addWorktree: (projectId: string, input: AddWorktreeInput) => call<AddWorktreeResult>('git:addWorktree', projectId, input),
  resolveLink: (projectId: string, path: string, raw: string) => call<string>('link:resolve', projectId, path, raw),
  checkWorktreeName: (projectId: string, name: string) => call<NameConflict | null>('git:checkWorktreeName', projectId, name),
  pruneWorktrees: (projectId: string) => call<void>('git:pruneWorktrees', projectId),
  removeWorktree: (projectId: string, input: RemoveWorktreeInput) =>
    call<{ branchWarning?: string }>('git:removeWorktree', projectId, input),
  cleanupList: () => call<CleanupList>('cleanup:list'),
  cleanupRemove: (targets: CleanupTarget[], deleteBranch: boolean) => call<CleanupOutcome[]>('cleanup:remove', targets, deleteBranch),
  listSessions: (projectId: string, path: string) => call<SessionMeta[]>('claude:sessions', projectId, path),
  claudeContext: (projectId: string, path: string, sessionId: string) => call<ContextReport>('claude:context', projectId, path, sessionId),
  sessionUsage: (projectId: string, path: string) => call<SessionUsage | null>('claude:usage', projectId, path),
  latestReply: (projectId: string, path: string) => call<LatestReply | null>('claude:latestReply', projectId, path),
  openInEditor: (projectId: string, path: string) => call<void>('editor:open', projectId, path),
  openProjectInEditor: (projectId: string) => call<void>('editor:openProject', projectId),
  notifyTest: () => call<NotifyTestResult>('notify:test'),
  notifyLastError: () => call<string | null>('notify:lastError'),
  previewSound: (name: string) => call<void>('notify:previewSound', name),
  saveSettings: (patch: Partial<Settings> & { worktreeBaseDir?: string | null }) => call<Settings>('settings:save', patch),
  setProjectSetup: (id: string, input: { postCreateCommand: string | null; copyEnv: boolean; copyPaths?: string[]; model?: string | null; account?: string | null }) => call<void>('projects:setSetup', id, input),
  groupCreate: (input: { name: string; members: GroupMember[] }) => call<Group>('groups:create', input),
  groupUpdate: (id: string, input: { name: string; members: GroupMember[] }) => call<Group>('groups:update', id, input),
  groupRemove: (id: string, deleteFolder: boolean) => call<void>('groups:remove', id, deleteFolder),
  groupChooseReference: (id: string) => call<Group>('groups:chooseReference', id),
  groupPickScope: (id: string) => call<Group>('groups:pickScope', id),
  groupRemoveScopeEntry: (id: string, rel: string) => call<Group>('groups:removeScopeEntry', id, rel),
  groupImportScope: (id: string) => call<ScopeImportResult>('groups:importScope', id),
  groupScopeStatus: (id: string) => call<ScopeStatusInfo | null>('groups:scopeStatus', id),
  groupPrompt: (id: string, action: string, fromWorktreePath: string, toWorktreePath?: string) => call<GroupPromptResult>('groups:prompt', id, action, fromWorktreePath, toWorktreePath),
  groupKeepAdrs: (id: string) => call<{ dir: string; copied: string[]; skipped: string[] } | null>('groups:keepAdrs', id),
  groupFiles: (id: string) => call<GroupFileEntry[]>('groups:files', id),
  groupFileRead: (id: string, rel: string) => call<GroupFileContent>('groups:fileRead', id, rel),
  groupFileWrite: (id: string, rel: string, content: string, mtimeMs: number, force?: boolean) => call<number>('groups:fileWrite', id, rel, content, mtimeMs, force),
  groupFileCreate: (id: string, rel: string, content?: string) => call<GroupFileEntry>('groups:fileCreate', id, rel, content),
  groupFileDelete: (id: string, rel: string) => call<void>('groups:fileDelete', id, rel),
  groupOpen: (id: string, target: 'finder' | 'editor') => call<void>('groups:open', id, target),
  saveWorkspace: (input: Omit<SavedWorkspace, 'id' | 'savedAt'>) => call<SavedWorkspace>('workspaces:save', input),
  deleteWorkspace: (id: string) => call<void>('workspaces:delete', id),
  search: (projectId: string, path: string, query: SearchQuery, replacement?: string) => call<SearchResult>('search:find', projectId, path, query, replacement),
  replace: (projectId: string, path: string, query: SearchQuery, replacement: string, targets: { path: string; mtimeMs: number }[]) => call<ReplaceResult>('search:replace', projectId, path, query, replacement, targets),
  listFiles: (projectId: string, path: string) => call<FileList>('files:list', projectId, path),
  readFile: (projectId: string, path: string, rel: string) => call<{ content: string; mtimeMs: number }>('files:read', projectId, path, rel),
  writeFile: (projectId: string, path: string, rel: string, content: string, mtimeMs: number, force?: boolean) => call<number>('files:write', projectId, path, rel, content, mtimeMs, force),
  createFile: (projectId: string, path: string, rel: string, content?: string) => call<void>('files:createFile', projectId, path, rel, content),
  createFolder: (projectId: string, path: string, rel: string) => call<void>('files:createFolder', projectId, path, rel),
  renameFile: (projectId: string, path: string, from: string, to: string) => call<void>('files:rename', projectId, path, from, to),
  duplicateFile: (projectId: string, path: string, rel: string) => call<string>('files:duplicate', projectId, path, rel),
  trashFile: (projectId: string, path: string, rel: string) => call<void>('files:trash', projectId, path, rel),
  revealFile: (projectId: string, path: string, rel: string) => call<void>('files:reveal', projectId, path, rel),
  takeSession: () => call<LastSession | null>('session:take'),
  saveSession: (s: { screen: string; screens: Record<string, unknown> }) => call<void>('session:save', s),
  diffSummary: (projectId: string, path: string, mode: DiffMode) => call<DiffSummary>('diff:summary', projectId, path, mode),
  diffFile: (projectId: string, path: string, mode: DiffMode, file: string) => call<FileDiff>('diff:file', projectId, path, mode, file),
  reviewSummary: (projectId: string, path: string, mode: DiffMode) => call<ReviewSummary>('review:summary', projectId, path, mode),
  flows: (projectId: string, path: string, mode: DiffMode) => call<FlowView | null>('flows:get', projectId, path, mode),
  buildFlows: (projectId: string, path: string, mode: DiffMode) => call<FlowView>('flows:build', projectId, path, mode),
  reviewMark: (projectId: string, path: string, mode: DiffMode, file: string, sig: string, reviewed: boolean) => call<void>('review:mark', projectId, path, mode, file, sig, reviewed),
  serversList: (projectId: string, fresh?: boolean) => call<Record<string, ServerInfo[]>>('servers:list', projectId, fresh),
  serverOpen: (projectId: string, path: string, port: number) => call<void>('servers:open', projectId, path, port),
  serverStop: (projectId: string, path: string, pid: number) => call<void>('servers:stop', projectId, path, pid),
  copyLocalFiles: (projectId: string, path: string) => call<{ count: number; truncated: boolean }>('worktree:copyLocal', projectId, path),
  copyCandidates: (projectId: string) => call<{ name: string; dir: boolean }[]>('worktree:copyCandidates', projectId),
  checkTools: () => call<ToolStatus[]>('tools:check'),
  updateCheck: () => call<UpdateResult>('update:check'),
  updateOpenReleases: () => call<void>('update:openReleases'),
  onUpdateAvailable: (cb: (version: string) => void) => on<[string]>('update:available', cb),
  checkLinks: (projectId: string, path: string, candidates: string[]) => call<boolean[]>('link:check', projectId, path, candidates),
  openLink: (projectId: string, path: string, ref: { path: string; line?: number; col?: number }) => call<void>('link:open', projectId, path, ref),
  reveal: (projectId: string, path: string) => call<void>('shell:reveal', projectId, path),
  hooksPreview: (projectId: string, mode: HooksMode) => call<HooksPreview>('hooks:preview', projectId, mode),
  hooksApply: (projectId: string, mode: HooksMode, items: { path: string; digest: string }[]) => call<HooksApplyResult>('hooks:apply', projectId, mode, items),
  workspaceChooseDir: () => call<string | null>('workspace:chooseDir'),
  workspacePreview: (input: WorkspaceInput) => call<WorkspacePreview>('workspace:preview', input),
  workspaceWrite: (input: WorkspaceInput, overwrite: boolean) => call<{ target: string }>('workspace:write', input, overwrite),
  workspaceOpen: (input: WorkspaceInput) => call<void>('workspace:open', input),
  pty: {
    create: (input: CreatePtyInput) => call<string>('pty:create', input),
    write: (id: string, data: string) => ipcRenderer.send('pty:write', id, data),
    resize: (id: string, cols: number, rows: number) => ipcRenderer.send('pty:resize', id, cols, rows),
    kill: (id: string) => ipcRenderer.send('pty:kill', id),
    /** One shared IPC listener; data is routed by pty id so N terminals don't each filter every message. */
    onData: (id: string, cb: (data: string) => void) => {
      dataHandlers.set(id, cb)
      return () => {
        if (dataHandlers.get(id) === cb) dataHandlers.delete(id)
      }
    },
    onExit: (cb: (id: string, code: number) => void) => {
      const h = (_: unknown, id: string, code: number) => cb(id, code)
      ipcRenderer.on('pty:exit', h)
      return () => {
        ipcRenderer.removeListener('pty:exit', h)
      }
    }
  },
  chat: {
    start: (projectId: string, path: string, model?: string) => call<string>('chat:start', projectId, path, model),
    resume: (projectId: string, path: string, sessionId: string) => call<ChatResumed>('chat:resume', projectId, path, sessionId),
    send: (id: string, text: string, images?: ChatImage[]) => call<void>('chat:send', id, text, images),
    commands: (id: string) => call<ChatMenu>('chat:commands', id),
    answer: (id: string, requestId: string, answer: ChatAnswer) => call<void>('chat:answer', id, requestId, answer),
    interrupt: (id: string) => call<void>('chat:interrupt', id),
    setMode: (id: string, mode: ChatMode) => call<void>('chat:setMode', id, mode),
    close: (id: string) => call<void>('chat:close', id),
    allowed: (projectId: string) => call<ChatAllow>('chat:allowed', projectId),
    forget: (projectId: string, kind: ChatAllowKind, value: string) => call<ChatAllow>('chat:forget', projectId, kind, value),
    onEvent: (cb: (id: string, event: ChatEvent) => void) => {
      const h = (_: unknown, id: string, event: ChatEvent) => cb(id, event)
      ipcRenderer.on('chat:event', h)
      return () => {
        ipcRenderer.removeListener('chat:event', h)
      }
    }
  },
  speech: {
    available: () => call<boolean>('speech:available'),
    start: (chatId: string) => call<void>('speech:start', chatId),
    stop: (chatId: string) => call<void>('speech:stop', chatId),
    cancel: (chatId: string) => call<void>('speech:cancel', chatId),
    onEvent: (cb: (chatId: string, event: SpeechEvent) => void) => on('speech:event', cb)
  },
  limits: {
    get: (account: string) => call<LimitState>('limits:get', account),
    continue: (account: string) => call<void>('limits:continue', account),
    onUpdate: (cb: (state: LimitState) => void) => on('limits:update', cb)
  },
  onFocus: (cb: () => void) => {
    const h = () => cb()
    ipcRenderer.on('app:focus', h)
    return () => {
      ipcRenderer.removeListener('app:focus', h)
    }
  }
}

ipcRenderer.on('pty:data', (_: unknown, id: string, data: string) => dataHandlers.get(id)?.(data))

contextBridge.exposeInMainWorld('api', api)
export type Api = typeof api
