/** What removing a worktree would take with it. Read-only. */
import { createHash } from 'node:crypto'
import { relative, isAbsolute } from 'node:path'
import { MAX_NAMED_FILES, type CleanupRow, type FileNames } from '../../shared/cleanup'
import type { Worktree } from '../../shared/types'
import { git } from './git'

/** `status --porcelain -z`: "XY path", and a rename or copy is followed by its old path. */
export function parsePorcelain(z: string): { changed: string[]; untracked: string[] } {
  const changed: string[] = []
  const untracked: string[] = []
  const parts = z.split('\0')
  for (let i = 0; i < parts.length; i++) {
    const entry = parts[i]
    if (entry.length < 4) continue
    const code = entry.slice(0, 2)
    ;(code === '??' ? untracked : changed).push(entry.slice(3))
    if (/[RC]/.test(code)) i++
  }
  return { changed, untracked }
}

const named = (paths: string[]): FileNames => ({ count: paths.length, names: paths.slice(0, MAX_NAMED_FILES) })

/** Another worktree inside this folder would be deleted with it. */
export const holdsAnother = (path: string, others: string[]): boolean =>
  others.some((o) => {
    const rel = relative(path, o)
    return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel)
  })

export async function inspectWorktree(wt: Worktree, mainHead: string): Promise<Omit<CleanupRow, 'projectId' | 'lastUsedMs'> & { committedMs: number | null }> {
  const g = (args: string[]) => git(['--no-optional-locks', ...args], wt.path)
  const count = async (args: string[]) => Number((await g(['rev-list', '--count', 'HEAD', ...args])).trim()) || 0
  const [status, ignored, remotes, committed] = await Promise.all([
    g(['status', '--porcelain', '-z', '--untracked-files=all']),
    g(['ls-files', '--others', '--ignored', '--exclude-standard', '--directory', '-z']),
    g(['remote']),
    g(['log', '-1', '--format=%ct']).catch(() => '')
  ])
  const hasRemote = remotes.trim() !== ''
  const { changed, untracked } = parsePorcelain(status)
  const skipped = ignored.split('\0').filter(Boolean)
  const [unpushed, orphaned] = await Promise.all([
    count(['--not', ...(hasRemote ? ['--remotes'] : [mainHead])]),
    wt.detached ? count(['--not', '--branches', '--remotes', '--tags']) : 0
  ])
  return {
    path: wt.path,
    branch: wt.branch,
    head: wt.head,
    locked: wt.locked,
    changed: named(changed),
    untracked: named(untracked),
    ignored: named(skipped),
    unpushed,
    hasRemote,
    orphaned,
    committedMs: Number(committed.trim()) * 1000 || null,
    token: createHash('sha256').update(JSON.stringify([wt.head, changed, untracked, skipped])).digest('hex')
  }
}
