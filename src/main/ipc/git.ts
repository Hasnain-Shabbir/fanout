import { DEFAULT_COPY_PATHS } from '../../shared/copyPaths'
import type { AddWorktreeInput, AddWorktreeResult, BranchInfo, Project, RemoveWorktreeInput, WorktreeGitStatus } from '../../shared/types'
import { ctx, pendingPostCreate } from '../app/state'
import { addWorktree, branchInfo, copyCandidates, listWorktrees, pruneWorktrees, removeWorktree, repoStatuses } from '../git/git'
import { checkWorktreeName } from '../worktree/nameCheck'
import { refreshProjectWorkspace } from '../workspace/projectWorkspace'
import { copyIntoWorktree } from '../worktree/copyFiles'
import { knownWorktree, project } from './guards'
import { handle } from './handle'

/** Source = the main checkout from git's own list; the list of paths comes from config, never from the renderer. */
async function copyLocalFiles(p: Project, dest: string) {
  const main = (await listWorktrees(p.repoPath)).find((w) => w.isMain)
  if (!main) throw new Error('main checkout not found')
  return copyIntoWorktree(main.path, dest, p.copyPaths ?? DEFAULT_COPY_PATHS)
}

/** The one way a worktree goes away, so what runs in it is ended the same way from every screen. */
export async function removeAndCleanUp(p: Project, input: RemoveWorktreeInput): Promise<{ branchWarning?: string }> {
  const res = await removeWorktree({ repoPath: p.repoPath, ...input })
  ctx.ptys.killForWorktree(input.path)
  ctx.chats.closeFor(input.path)
  await refreshProjectWorkspace(p)
  return res
}

export function registerGit(): void {
  handle('git:worktrees', (projectId: string) => listWorktrees(project(projectId).repoPath))
  handle('git:statuses', (projectId: string): Promise<Record<string, WorktreeGitStatus>> => repoStatuses(project(projectId).repoPath))
  handle('git:branches', (projectId: string): Promise<BranchInfo> => branchInfo(project(projectId).repoPath))

  handle('git:addWorktree', async (projectId: string, input: AddWorktreeInput): Promise<AddWorktreeResult> => {
    const p = project(projectId)
    const { copyEnv, ...gitInput } = input
    const path = await addWorktree({ repoPath: p.repoPath, ...gitInput, baseDir: ctx.store.get().settings.worktreeBaseDir })
    pendingPostCreate.add(path)
    await refreshProjectWorkspace(p)
    const result: AddWorktreeResult = { path, envCopied: [] }
    if (copyEnv === true) {
      try {
        const r = await copyLocalFiles(p, path)
        result.envCopied = r.copied
        if (r.truncated) result.copyTruncated = true
      } catch (e) {
        result.envWarning = `Worktree created, but copying files from the main checkout failed: ${e instanceof Error ? e.message : String(e)}`
      }
    }
    return result
  })

  // For worktrees that exist already (made before copying was on, or outside the app). Never overwrites.
  handle('worktree:copyLocal', async (projectId: string, path: string) => {
    const { p, wt } = await knownWorktree(projectId, path)
    if (wt.isMain) throw new Error('This is the main checkout: there is nothing to copy into it')
    const r = await copyLocalFiles(p, wt.path)
    return { count: r.count, truncated: r.truncated }
  })

  handle('git:removeWorktree', async (projectId: string, input: RemoveWorktreeInput) => {
    const { p } = await knownWorktree(projectId, input.path)
    return removeAndCleanUp(p, input)
  })

  // Read-only: the create dialog asks this as you type.
  handle('git:checkWorktreeName', async (projectId: string, name: string) => {
    const p = project(projectId)
    return checkWorktreeName(p.repoPath, String(name), await listWorktrees(p.repoPath), ctx.store.get().settings.worktreeBaseDir)
  })

  // Only after the renderer's confirm; prune only touches records whose folders are already gone.
  handle('git:pruneWorktrees', async (projectId: string) => {
    const p = project(projectId)
    await pruneWorktrees(p.repoPath)
    await refreshProjectWorkspace(p)
  })

  handle('worktree:copyCandidates', async (projectId: string) => {
    const p = project(projectId)
    const main = (await listWorktrees(p.repoPath)).find((w) => w.isMain)
    if (!main) throw new Error('main checkout not found')
    return copyCandidates(main.path)
  })
}
