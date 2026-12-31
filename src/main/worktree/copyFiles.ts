import { constants, copyFileSync, lstatSync, mkdirSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { segmentMatcher, validateCopyPatterns } from '../../shared/copyPaths'

/** Never descended into when a copied folder is walked (huge or not config). */
const SKIP_DIRS = new Set(['.git', 'node_modules'])
export const LIMITS = { files: 2000, bytes: 50 * 1024 * 1024 } as const

export interface CopyResult {
  /** Relative paths copied (capped at 200 for display). */
  copied: string[]
  count: number
  /** Entries not copied: symlinks, already present in the worktree, or over the limits. */
  skipped: number
  truncated: boolean
}

/**
 * Plain file copy (no shell) of the user's chosen paths from the main checkout into a new worktree. Files and folders
 * (recursively); COPYFILE_EXCL so anything git already checked out, or already there, is never overwritten; symlinks
 * are never followed or copied (source or destination side); `.git`, `node_modules` and `.claude/worktrees` are skipped; bounded by file
 * count and total size. `mainDir`/`destDir` come from git's worktree list and the patterns from config, in main.
 */
export function copyIntoWorktree(mainDir: string, destDir: string, patterns: readonly string[], limits: { files: number; bytes: number } = LIMITS): CopyResult {
  const src = resolve(mainDir)
  const dest = resolve(destDir)
  if (src === dest) throw new Error('Source and destination are the same folder')
  const checked = validateCopyPatterns([...patterns])
  if (!checked.ok) throw new Error(checked.error)

  const res: CopyResult = { copied: [], count: 0, skipped: 0, truncated: false }
  let bytes = 0

  const isRealDir = (p: string): boolean => {
    try {
      const st = lstatSync(p)
      return st.isDirectory() && !st.isSymbolicLink()
    } catch {
      return false
    }
  }
  /** Create dest parents one level at a time, refusing to pass through a symlink that already exists. */
  const ensureDestDir = (rel: string[]): boolean => {
    let cur = dest
    for (const seg of rel) {
      cur = join(cur, seg)
      try {
        const st = lstatSync(cur)
        if (st.isSymbolicLink() || !st.isDirectory()) return false
      } catch {
        mkdirSync(cur)
      }
    }
    return true
  }
  const full = () => res.count >= limits.files || bytes >= limits.bytes

  const copyEntry = (rel: string[]): void => {
    if (full()) {
      res.truncated = true
      return
    }
    const from = join(src, ...rel)
    let st
    try {
      st = lstatSync(from)
    } catch {
      return
    }
    if (st.isSymbolicLink()) {
      res.skipped++
      return
    }
    if (st.isDirectory()) {
      if (SKIP_DIRS.has(rel[rel.length - 1])) return
      // Claude Code's own worktrees: whole checkouts, not config.
      if (rel[rel.length - 1] === 'worktrees' && rel[rel.length - 2] === '.claude') return
      let names: string[]
      try {
        names = readdirSync(from)
      } catch {
        res.skipped++
        return
      }
      for (const n of names.sort()) copyEntry([...rel, n])
      return
    }
    if (!st.isFile()) {
      res.skipped++
      return
    }
    if (bytes + st.size > limits.bytes) {
      res.truncated = true
      res.skipped++
      return
    }
    if (!ensureDestDir(rel.slice(0, -1))) {
      res.skipped++
      return
    }
    try {
      copyFileSync(from, join(dest, ...rel), constants.COPYFILE_EXCL)
      bytes += st.size
      res.count++
      if (res.copied.length < 200) res.copied.push(rel.join('/'))
    } catch {
      res.skipped++ // already exists in the worktree
    }
  }

  for (const pattern of checked.value) {
    const segs = pattern.split('/')
    const parent = segs.slice(0, -1)
    // Every source folder on the way must be a real directory (not a symlink out of the checkout).
    let ok = true
    for (let i = 1; i <= parent.length; i++) if (!isRealDir(join(src, ...parent.slice(0, i)))) ok = false
    if (!ok) continue
    const last = segs[segs.length - 1]
    if (last.includes('*')) {
      const match = segmentMatcher(last)
      let names: string[] = []
      try {
        names = readdirSync(join(src, ...parent)).filter(match).sort()
      } catch {
        /* folder missing: nothing to copy */
      }
      for (const n of names) copyEntry([...parent, n])
    } else copyEntry(segs)
  }
  return res
}
