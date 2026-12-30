import { ipcMain } from 'electron'
import { groupLaunchArgs } from '../../shared/groupPrompts'
import { modelArgs, validateModel } from '../../shared/models'
import { validatePostCreateCommand } from '../../shared/settingsValidation'
import type { CreatePtyInput } from '../../shared/types'
import { ctx, pendingPostCreate } from '../app/state'
import { configDirFor } from '../claude/accounts'
import { isSessionId } from '../claude/sessions'
import { userShell } from '../tools/resolve'
import { groupFolder } from './groupLookup'
import { knownWorktree, safeReal } from './guards'
import { handle, trustedSender } from './handle'

export function registerPty(): void {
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
      const g = ctx.store.get().groups.find((x) => x.id === input.groupId)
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
    // One-off choice from the renderer, else the project default from config; both re-validated here.
    const sessionModel = validateModel(input.model)
    if (!sessionModel.ok) throw new Error(sessionModel.error)
    if (sessionModel.value && input.kind !== 'claude') throw new Error('A model only applies to Claude sessions')
    const projectModel = validateModel(p.model)
    const s = ctx.store.get().settings
    const id = ctx.ptys.spawn({
      cwd: wt.path,
      kind: input.kind,
      cols: input.cols,
      rows: input.rows,
      shell: userShell(),
      autoStartClaude: s.autoStartClaude,
      claudeArgs: [...s.claudeArgs, ...modelArgs(sessionModel.value, projectModel.ok ? projectModel.value : undefined)],
      configDir: configDirFor(ctx.store.get(), p),
      groupArgs,
      session: launch,
      newSessionId: input.newSessionId,
      postCreateCommand
    })
    ctx.status.add(id, { projectId: input.projectId, worktreePath: wt.path, kind: input.kind })
    return id
  })
  // High-frequency; fire-and-forget. Ids are random pty ids from pty:create; unknown ids are no-ops.
  ipcMain.on('pty:write', (e, id: string, data: string) => {
    if (!trustedSender(e)) return
    ctx.status.input(id)
    ctx.ptys.write(id, data)
  })
  ipcMain.on('pty:resize', (e, id: string, cols: number, rows: number) => {
    if (!trustedSender(e)) return
    ctx.status.resize(id)
    ctx.ptys.resize(id, cols, rows)
  })
  ipcMain.on('pty:kill', (e, id: string) => {
    if (!trustedSender(e)) return
    ctx.ptys.kill(id)
    ctx.status.remove(id) // tab closed by the user: forget it (an already-exited tab has no pty left to kill)
  })
}
