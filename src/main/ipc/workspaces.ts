import { dialog } from 'electron'
import { randomUUID } from 'node:crypto'
import { realpathSync } from 'node:fs'
import { join } from 'node:path'
import type { SavedWorkspace, WorkspaceInput, WorkspacePreview } from '../../shared/types'
import { buildWorkspace, validateFolders, validateWorkspaceName, workspaceFileName } from '../../shared/workspace'
import { MAX_WORKSPACES, validateWorkspace } from '../../shared/workspaces'
import { approvedWorkspaceDirs, ctx } from '../app/state'
import { resolveTool, run } from '../tools/resolve'
import { wsDefaultDir } from '../workspace/projectWorkspace'
import { targetState, writeWorkspaceFile } from '../workspace/workspace'
import { knownWorktree } from './guards'
import { handle } from './handle'

export function registerWorkspaces(): void {
  // Saved workspaces (screen layouts). Main is the authority: the payload is re-validated, ids and times are set here, and a name
  // that already exists is overwritten. Nothing in a workspace runs anything; opening a tab goes through pty:create's own checks.
  handle('workspaces:save', (input: unknown): SavedWorkspace => {
    const body = input && typeof input === 'object' && !Array.isArray(input) ? (input as Record<string, unknown>) : {}
    const name = typeof body.name === 'string' ? body.name.trim().toLowerCase() : ''
    const same = ctx.store.get().workspaces.find((w) => w.name.toLowerCase() === name)
    const r = validateWorkspace({ ...body, id: same?.id ?? randomUUID(), savedAt: Date.now() }, new Set(ctx.store.get().projects.map((p) => p.id)))
    if (!r.ok) throw new Error(r.error)
    if (!same && ctx.store.get().workspaces.length >= MAX_WORKSPACES) throw new Error(`At most ${MAX_WORKSPACES} workspaces: delete one first`)
    ctx.store.update((c) => {
      c.workspaces = same ? c.workspaces.map((w) => (w.id === same.id ? r.value : w)) : [...c.workspaces, r.value]
    })
    return r.value
  })

  handle('workspaces:delete', (id: string) => {
    ctx.store.update((c) => {
      c.workspaces = c.workspaces.filter((w) => w.id !== id)
    })
  })

  // ---- .code-workspace generation. Folder paths come from git's list (never the renderer); the file goes to
  // the app's own folder or a folder the user picked with the native dialog, and is never overwritten silently. ----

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
    const r = await dialog.showOpenDialog(ctx.win!, { title: 'Folder for the .code-workspace file', properties: ['openDirectory', 'createDirectory'] })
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
    const bin = await resolveTool(ctx.store.get().settings.editorCmd)
    if (bin) await run(bin, [target])
    else await run('open', ['-a', 'Visual Studio Code', target])
  })
}
