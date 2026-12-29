import { dialog } from 'electron'
import { randomUUID } from 'node:crypto'
import { realpathSync } from 'node:fs'
import { homedir } from 'node:os'
import { DEFAULT_COPY_PATHS, validateCopyPatterns } from '../../shared/copyPaths'
import { validateModel } from '../../shared/models'
import { validateLabel, validatePostCreateCommand } from '../../shared/settingsValidation'
import type { AddProjectResult, Config, Project } from '../../shared/types'
import { updateBadge } from '../app/badge'
import { ctx } from '../app/state'
import { isSessionId } from '../claude/sessions'
import { GitError, initRepoWithCommit, repoToplevel } from '../git/git'
import { worktreeKey } from '../status/status'
import { knownWorktree, project } from './guards'
import { handle } from './handle'

export function registerProjects(): void {
  handle('config:get', (): { config: Config; warning?: string } => ({ config: ctx.store.get(), warning: ctx.store.loadWarning }))

  handle('ui:setCollapsed', (id: string, collapsed: boolean) => {
    if (typeof id !== 'string' || id.length === 0 || id.length > 200) throw new Error('Invalid id')
    ctx.store.update((c) => {
      c.ui.collapsed[id] = collapsed === true
    })
  })

  const registerProject = (top: string): Project => {
    if (ctx.store.get().projects.some((p) => p.repoPath === top)) throw new Error('Project already added')
    const p: Project = { id: randomUUID(), name: top.split('/').pop() || top, repoPath: top }
    ctx.store.update((c) => c.projects.push(p))
    return p
  }
  /** The one folder `projects:initRepo` may initialise: picked in the native dialog, not a repository, set by `projects:add` only. */
  let pendingInitDir: string | null = null

  handle('projects:add', async (): Promise<AddProjectResult> => {
    pendingInitDir = null
    const r = await dialog.showOpenDialog(ctx.win!, { title: 'Choose a project folder', properties: ['openDirectory', 'createDirectory'] })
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
    ctx.store.update((c) => {
      c.ui.sidebarHidden = hidden === true
    })
  })

  handle('ui:setActive', async (projectId: string | null, path: string | null) => {
    if (projectId === null || path === null) {
      ctx.activeKey = null
      return
    }
    await knownWorktree(projectId, path)
    ctx.activeKey = worktreeKey(projectId, path)
  })

  handle('projects:setMuted', (id: string, muted: boolean) => {
    project(id)
    ctx.store.update((c) => {
      c.projects.find((p) => p.id === id)!.muted = muted === true
    })
    updateBadge()
  })

  handle('projects:setGroup', (id: string, group: string | null) => {
    project(id)
    const g = typeof group === 'string' ? group.trim().slice(0, 60) : ''
    ctx.store.update((c) => {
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
    ctx.store.update((c) => {
      c.projects.find((x) => x.id === id)!.name = v.value!
    })
  })

  handle('projects:setWorktreeName', async (id: string, path: string, name: string | null) => {
    await knownWorktree(id, path)
    const v = validateLabel(name)
    if (!v.ok) throw new Error(v.error)
    ctx.store.update((c) => {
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
    ctx.store.update((c) => {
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
    ctx.ptys.killForWorktree(p.repoPath)
    ctx.chats.closeFor(p.repoPath)
    ctx.store.update((c) => {
      c.projects = c.projects.filter((x) => x.id !== id)
      delete c.ui.collapsed[id]
    })
  })

  handle('projects:setSetup', (id: string, input: { postCreateCommand: string | null; copyEnv: boolean; copyPaths?: string[]; model?: string | null; account?: string | null }) => {
    project(id)
    const v = validatePostCreateCommand(input?.postCreateCommand)
    if (!v.ok) throw new Error(v.error)
    const mv = input?.model === undefined ? undefined : validateModel(input.model)
    if (mv && !mv.ok) throw new Error(mv.error)
    const cp = input?.copyPaths === undefined ? undefined : validateCopyPatterns(input.copyPaths)
    if (cp && !cp.ok) throw new Error(cp.error)
    const account = input?.account
    if (account && !ctx.store.get().settings.claudeAccounts.some((a) => a.name === account)) throw new Error('Unknown Claude account')
    ctx.store.update((c) => {
      const p = c.projects.find((x) => x.id === id)!
      if (account) p.account = account
      else if (account === null) delete p.account
      if (v.value) p.postCreateCommand = v.value
      else delete p.postCreateCommand
      if (input.copyEnv === true) p.copyEnv = true
      else delete p.copyEnv
      if (mv?.ok) {
        if (mv.value) p.model = mv.value
        else delete p.model
      }
      if (cp?.ok) {
        if (cp.value.join('\n') === DEFAULT_COPY_PATHS.join('\n')) delete p.copyPaths
        else p.copyPaths = cp.value
      }
    })
  })
}
