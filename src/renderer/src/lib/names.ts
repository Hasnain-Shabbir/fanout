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
