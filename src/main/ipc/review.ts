import { MAX_REVIEW_WORKTREES } from '../../shared/review'
import type { DiffMode, Project, ReviewSummary } from '../../shared/types'
import { ctx } from '../app/state'
import { diffSummary } from '../git/git'
import { fileSignatures } from '../git/review'
import { diffMode, knownWorktree } from './guards'
import { handle } from './handle'

export async function reviewSummary(projectId: string, path: string, mode: DiffMode): Promise<{ p: Project; wtPath: string; summary: ReviewSummary }> {
  const { p, wt } = await knownWorktree(projectId, path)
  const summary = await diffSummary(wt.path, p.repoPath, diffMode(mode))
  const sigs = await fileSignatures(wt.path, summary.files)
  const marks = ctx.store.get().reviewed?.[wt.path] ?? {}
  const files = summary.files.map((f) => ({ ...f, sig: sigs.get(f.path)!, reviewed: marks[f.path] === sigs.get(f.path) }))
  return { p, wtPath: wt.path, summary: { ...summary, files } }
}

export function registerReview(): void {
  handle('review:summary', async (projectId: string, path: string, mode: DiffMode) => (await reviewSummary(projectId, path, mode)).summary)
  // The signature is what the user was looking at: a file that changed since then is not marked.
  handle('review:mark', async (projectId: string, path: string, mode: DiffMode, file: string, sig: string, reviewed: boolean): Promise<void> => {
    const { wtPath, summary } = await reviewSummary(projectId, path, mode)
    const entry = summary.files.find((f) => f.path === file)
    if (!entry) throw new Error('That file is no longer changed in this worktree')
    if (reviewed && entry.sig !== sig) throw new Error('That file changed since you opened it. Read it again before marking it.')
    ctx.store.update((c) => {
      const all = c.reviewed ?? {}
      const marks = { ...all[wtPath] }
      if (reviewed) marks[file] = entry.sig
      else delete marks[file]
      // Re-inserted last, so the worktrees dropped at the cap are the ones reviewed longest ago.
      delete all[wtPath]
      const rest = Object.entries(all).slice(-(MAX_REVIEW_WORKTREES - 1))
      c.reviewed = Object.fromEntries([...rest, [wtPath, marks]])
    })
  })
}
