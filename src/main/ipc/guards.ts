import { realpathSync } from 'node:fs'
import type { DiffMode, Project, Worktree } from '../../shared/types'
import { ctx } from '../app/state'
import { listWorktrees } from '../git/git'

export function project(id: string): Project {
  const p = ctx.store.get().projects.find((x) => x.id === id)
  if (!p) throw new Error('Unknown project')
  return p
}

/** Paths only ever come from git's own worktree list of a known project. */
export async function knownWorktree(projectId: string, path: string): Promise<{ p: Project; wt: Worktree }> {
  const p = project(projectId)
  const wt = (await listWorktrees(p.repoPath)).find((w) => w.path === path)
  if (!wt) throw new Error('Not a worktree of this project')
  return { p, wt }
}

export function safeReal(p: string): string | null {
  try {
    return realpathSync(p)
  } catch {
    return null
  }
}

export function diffMode(m: unknown): DiffMode {
  if (m !== 'changes' && m !== 'branch') throw new Error('Unknown diff mode')
  return m
}
