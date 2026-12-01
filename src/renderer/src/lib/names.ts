import type { Project, Worktree } from '@shared/types'

const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v : undefined)

/** Display name of a worktree: the user's label if set, else the branch, else the detached head. Never changes the real branch/folder. */
export function worktreeLabel(p: Pick<Project, 'worktreeNames'>, wt: Pick<Worktree, 'path' | 'branch' | 'head'>): string {
  return str(p.worktreeNames?.[wt.path]) ?? wt.branch ?? `(detached ${wt.head.slice(0, 7)})`
}

/** Display title of a Claude session: the user's label if set, else the title Claude's file gave. */
export function sessionLabel(p: Pick<Project, 'sessionNames'>, id: string, fallback: string): string {
  return str(p.sessionNames?.[id]) ?? fallback
}

/** Folder name for a new worktree made from a branch name: anything git or a folder name would dislike becomes '-'. */
export function folderFor(branch: string): string {
  return branch.trim().replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[-.]+|-+$/g, '')
}
