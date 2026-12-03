import { app } from 'electron'
import { join } from 'node:path'
import type { Project, Worktree } from '../../shared/types'
import { buildWorkspace, validateFolders, validateWorkspaceName, workspaceFileName } from '../../shared/workspace'
import { listWorktrees } from '../git/git'
import { defaultWorkspaceDir, targetState, writeWorkspaceFile } from './workspace'

export const wsDefaultDir = () => defaultWorkspaceDir(app.getPath('userData'))

/**
 * Rewrite the app-managed `<project>-all-worktrees.code-workspace` from git's current worktree list so VS Code
 * never points at a deleted folder and new worktrees show up. With `create` false it only refreshes a file that
 * already exists (used after add/remove). Best effort when not creating: never fails the git operation.
 */
export async function syncProjectWorkspace(p: Project, wts: Worktree[], create: boolean): Promise<string | null> {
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

export const refreshProjectWorkspace = async (p: Project): Promise<void> => {
  const wts = (await listWorktrees(p.repoPath)).filter((w) => !w.prunable)
  if (wts.length > 0) await syncProjectWorkspace(p, wts, false)
}
