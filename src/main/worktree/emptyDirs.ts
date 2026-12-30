/** Folders with nothing git would list in them, so the Explorer can show a folder that was just made. Read-only, bounded. */
import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { isGitName } from '../../shared/fileNames'

const MAX_VISITED = 5000

export async function emptyDirs(root: string, paths: string[], ignored: ReadonlySet<string>): Promise<string[]> {
  const used = new Set<string>()
  for (const p of paths) {
    const parts = p.split('/')
    for (let i = 1; i < parts.length; i++) used.add(parts.slice(0, i).join('/'))
  }
  const out: string[] = []
  const queue = ['']
  for (let i = 0; i < queue.length && i < MAX_VISITED; i++) {
    const rel = queue[i]
    const entries = await readdir(join(root, rel), { withFileTypes: true }).catch(() => [])
    // A repository or worktree inside this one is git's to list, not ours.
    if (rel && entries.some((e) => isGitName(e.name))) continue
    if (rel && !used.has(rel)) out.push(rel)
    for (const e of entries) {
      const child = rel ? `${rel}/${e.name}` : e.name
      if (e.isDirectory() && !isGitName(e.name) && !ignored.has(child)) queue.push(child)
    }
  }
  return out
}
