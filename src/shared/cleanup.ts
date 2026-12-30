/** The one screen that removes several worktrees at once: what main reports and what it is asked to remove. */

/** Names kept per list; the counts are always complete. */
export const MAX_NAMED_FILES = 500

export interface FileNames {
  count: number
  names: string[]
}

export interface CleanupRow {
  projectId: string
  path: string
  branch: string | null
  head: string
  locked: boolean
  /** Tracked files with uncommitted changes. */
  changed: FileNames
  untracked: FileNames
  /** Ignored by git, so removed without any warning from it: `.env`, `node_modules/`. */
  ignored: FileNames
  /** Commits not on any remote; without a remote, not in the main checkout. */
  unpushed: number
  hasRemote: boolean
  /** Commits of a detached HEAD that no branch or tag holds: removing the worktree loses them. */
  orphaned: number
  lastUsedMs: number | null
  /** Stands for what is listed here: removal is refused when it no longer matches. */
  token: string
}

export interface CleanupList {
  rows: CleanupRow[]
  /** Projects or worktrees that could not be read. */
  errors: string[]
}

export interface CleanupTarget {
  projectId: string
  path: string
  token: string
}

export interface CleanupOutcome {
  path: string
  removed: boolean
  error?: string
  branchWarning?: string
}
