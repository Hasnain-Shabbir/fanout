import type { CleanupList, CleanupOutcome, CleanupTarget } from '../../shared/cleanup'
import type { Project } from '../../shared/types'
import { ctx } from '../app/state'
import { sessionsDirFor } from '../claude/accounts'
import { listSessions } from '../claude/sessions'
import { holdsAnother, inspectWorktree } from '../git/cleanup'
import { listWorktrees } from '../git/git'
import { removeAndCleanUp } from './git'
import { knownWorktree } from './guards'
import { handle } from './handle'

const message = (e: unknown) => (e instanceof Error ? e.message : String(e))

async function inspectProject(p: Project, out: CleanupList): Promise<void> {
  const all = await listWorktrees(p.repoPath)
  const main = all.find((w) => w.isMain)
  if (!main) throw new Error('main checkout not found')
  const baseDir = sessionsDirFor(ctx.store.get().settings, p)
  // One at a time: a status of every file in each worktree at once would swamp the disk.
  for (const wt of all.filter((w) => !w.isMain && !w.prunable)) {
    try {
      const { committedMs, ...row } = await inspectWorktree(wt, main.head)
      const session = (await listSessions(wt.path, { baseDir, limit: 1 }))[0]?.updatedAt
      out.rows.push({ ...row, projectId: p.id, lastUsedMs: Math.max(session ?? 0, committedMs ?? 0) || null })
    } catch (e) {
      out.errors.push(`${wt.path}: ${message(e)}`)
    }
  }
}

export function registerCleanup(): void {
  handle('cleanup:list', async (): Promise<CleanupList> => {
    const out: CleanupList = { rows: [], errors: [] }
    for (const p of ctx.store.get().projects) {
      try {
        await inspectProject(p, out)
      } catch (e) {
        out.errors.push(`${p.name}: ${message(e)}`)
      }
    }
    return out
  })

  handle('cleanup:remove', async (targets: CleanupTarget[], deleteBranch: boolean): Promise<CleanupOutcome[]> => {
    if (!Array.isArray(targets) || targets.length > 500) throw new Error('Invalid list of worktrees')
    const outcomes: CleanupOutcome[] = []
    for (const t of targets) {
      try {
        const { p, wt } = await knownWorktree(t.projectId, t.path)
        if (wt.isMain) throw new Error('Refusing to remove the main checkout')
        if (wt.locked) throw new Error('It is locked')
        const projects = ctx.store.get().projects
        const others = (await Promise.all(projects.map((q) => listWorktrees(q.repoPath).catch(() => [])))).flat().map((w) => w.path)
        if (holdsAnother(wt.path, others)) throw new Error('Another worktree is inside its folder: remove that one first')
        const main = (await listWorktrees(p.repoPath)).find((w) => w.isMain)
        if (!main) throw new Error('main checkout not found')
        const now = await inspectWorktree(wt, main.head)
        if (now.token !== t.token) throw new Error('Its files or commits changed since you looked: check the list again')
        const force = now.changed.count + now.untracked.count > 0
        const r = await removeAndCleanUp(p, { path: wt.path, force, deleteBranch: deleteBranch === true })
        outcomes.push({ path: t.path, removed: true, branchWarning: r.branchWarning })
      } catch (e) {
        outcomes.push({ path: String(t?.path), removed: false, error: message(e) })
      }
    }
    return outcomes
  })
}
