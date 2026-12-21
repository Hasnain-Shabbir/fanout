import { lstatSync } from 'node:fs'
import { resolve } from 'node:path'
import type { Worktree } from '../../shared/types'
import { nextFreeName, type NameConflict } from '../../shared/worktreeName'
import { defaultWorktreePath, validateWorktreeName } from '../git/git'

const occupied = (p: string): boolean => {
  try {
    lstatSync(p) // lstat: a dangling symlink still occupies the name
    return true
  } catch {
    return false
  }
}

/**
 * Read-only: would a new worktree named `name` collide with something? Looks only at the target path the app would
 * use and at git's own worktree list; null = free. The suggestion is the first `name-N` that is free on both counts.
 */
export function checkWorktreeName(repoPath: string, name: string, worktrees: Worktree[], baseDir?: string): NameConflict | null {
  validateWorktreeName(name)
  const target = (n: string) => resolve(defaultWorktreePath(repoPath, n, baseDir))
  const registered = new Map(worktrees.map((w) => [resolve(w.path), w]))
  const taken = (n: string) => occupied(target(n)) || registered.has(target(n))
  const path = target(name)
  if (!taken(name)) return null
  const suggestion = nextFreeName(name, taken)
  const wt = registered.get(path)
  if (wt?.prunable || (wt && !occupied(path))) return { kind: 'missing', path, suggestion }
  if (wt) return { kind: 'worktree', path, branch: wt.branch, suggestion }
  return { kind: 'folder', path, suggestion }
}
