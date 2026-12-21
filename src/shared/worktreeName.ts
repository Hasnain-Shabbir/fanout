/** Worktree folder names: the rule git.ts enforces, and the helpers the create dialog uses to stay inside it. Pure. */

export const WORKTREE_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*$/
export const WORKTREE_NAME_ERROR = 'Worktree name may only contain letters, digits, ".", "_", "-" and must start with a letter or digit'
const MAX_NAME = 100

export const isWorktreeName = (s: string): boolean => s.length <= MAX_NAME && WORKTREE_NAME_RE.test(s)

/** What the user typed -> a valid folder name: "provider and specialties" -> "provider-and-specialties", "feature/x" -> "feature-x". '' if nothing usable is left. */
export function toFolderName(input: string): string {
  return input
    .trim()
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^[^A-Za-z0-9]+/, '')
    .replace(/[-.]+$/, '')
    .slice(0, MAX_NAME)
}

/** `name`, else `name-2`, `name-3`, … : the first one `taken` says is free. null after `limit` tries. */
export function nextFreeName(name: string, taken: (candidate: string) => boolean, limit = 50): string | null {
  if (!taken(name)) return name
  for (let i = 2; i <= limit; i++) {
    const c = `${name}-${i}`
    if (!taken(c)) return c
  }
  return null
}

/**
 * Why a worktree folder name cannot be used as is (from `git:checkWorktreeName`):
 *  - worktree: a live worktree already uses that folder (maybe on another branch now);
 *  - missing: git still has a record of a worktree there but the folder is gone (`git worktree prune` clears it);
 *  - folder: something else already exists at that path.
 */
export type NameConflict =
  | { kind: 'worktree'; path: string; branch: string | null; suggestion: string | null }
  | { kind: 'missing'; path: string; suggestion: string | null }
  | { kind: 'folder'; path: string; suggestion: string | null }
