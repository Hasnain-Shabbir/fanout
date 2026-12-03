import type { DiffMode, DiffSummary, FileDiff } from '../../shared/types'
import { diffSummary, fileDiff } from '../git/git'
import { knownWorktree } from './guards'
import { handle } from './handle'

export function registerDiff(): void {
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
}
