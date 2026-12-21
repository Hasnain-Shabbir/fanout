import { realpathSync, statSync } from 'node:fs'
import { isAbsolute, relative, resolve, sep } from 'node:path'

/** Pure containment test on already-resolved absolute paths: `target` is `root` or below it (not a sibling sharing a prefix). */
export function isInside(root: string, target: string): boolean {
  const r = root.length > 1 ? root.replace(/\/+$/, '') : root
  return target === r || target.startsWith(r === sep ? sep : r + sep)
}

/**
 * Resolve a file reference from terminal output against a worktree. Returns the real (symlink-free)
 * path only when it exists, is a regular file, and its real path is inside the worktree's real path.
 * `..` segments and symlinks that point outside are rejected because the check runs on realpaths.
 * `~` is not expanded. Never throws.
 */
export function resolveInsideWorktree(worktreeRoot: string, raw: string): string | null {
  try {
    if (typeof raw !== 'string' || raw.length === 0 || raw.length > 1024 || raw.includes('\0')) return null
    const realRoot = realpathSync(worktreeRoot)
    const target = isAbsolute(raw) ? raw : resolve(realRoot, raw)
    const real = realpathSync(target)
    if (!isInside(realRoot, real)) return null
    return statSync(real).isFile() ? real : null
  } catch {
    return null // missing, unreadable, loop...
  }
}

/** The same check as `resolveInsideWorktree`, returned as a '/'-separated path relative to the worktree (what the Files tab uses). */
export function relativeInsideWorktree(worktreeRoot: string, raw: string): string | null {
  const real = resolveInsideWorktree(worktreeRoot, raw)
  if (!real) return null
  return relative(realpathSync(worktreeRoot), real).split(sep).join('/')
}
