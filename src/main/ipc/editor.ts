import { shell } from 'electron'
import { gotoArg } from '../../shared/links'
import { ctx } from '../app/state'
import { listWorktrees } from '../git/git'
import { relativeInsideWorktree, resolveInsideWorktree } from '../links/links'
import { resolveTool, run } from '../tools/resolve'
import { syncProjectWorkspace } from '../workspace/projectWorkspace'
import { knownWorktree, project } from './guards'
import { handle } from './handle'

export function registerEditor(): void {
  handle('editor:open', async (projectId: string, path: string) => {
    await knownWorktree(projectId, path)
    const cmd = ctx.store.get().settings.editorCmd
    const bin = await resolveTool(cmd)
    if (bin) await run(bin, [path])
    else await run('open', ['-a', 'Visual Studio Code', path]) // fallback when `code` isn't on PATH
  })

  // Which candidate file references from terminal output are real files inside this worktree (one call per hovered line).
  handle('link:check', async (projectId: string, path: string, candidates: string[]): Promise<boolean[]> => {
    const { wt } = await knownWorktree(projectId, path)
    if (!Array.isArray(candidates) || candidates.length > 50) throw new Error('Bad link candidates')
    return candidates.map((c) => resolveInsideWorktree(wt.path, c) !== null)
  })

  // Click on path[:line[:col]] -> `code -g file:line:col`. Rejects anything that is not a real file inside the worktree.
  handle('link:open', async (projectId: string, path: string, ref: { path: string; line?: number; col?: number }) => {
    const { wt } = await knownWorktree(projectId, path)
    const real = typeof ref?.path === 'string' ? resolveInsideWorktree(wt.path, ref.path) : null
    if (!real) throw new Error('That file is not inside this worktree')
    const num = (n: unknown) => (typeof n === 'number' && Number.isInteger(n) && n > 0 && n < 10_000_000 ? n : undefined)
    const target = gotoArg(real, num(ref.line), num(ref.line) ? num(ref.col) : undefined)
    const bin = await resolveTool(ctx.store.get().settings.editorCmd)
    if (bin) await run(bin, ['-g', target])
    else await run('open', ['-a', 'Visual Studio Code', real]) // fallback: opens the file (no line) when `code` isn't on PATH
  })

  // Click on path[:line] when links open in Fanout: the worktree-relative path of a real file inside the worktree (same check as link:open).
  handle('link:resolve', async (projectId: string, path: string, raw: string): Promise<string> => {
    const { wt } = await knownWorktree(projectId, path)
    const rel = typeof raw === 'string' ? relativeInsideWorktree(wt.path, raw) : null
    if (!rel) throw new Error('That file is not inside this worktree')
    return rel
  })

  // "Open the whole project in VS Code": one window with every worktree of the project as a folder. The folder list
  // comes from git's own list; the file is app-managed (fixed name derived from the project name, in the app's own
  // folder, never in a repo) so it is rewritten atomically each time to follow added/removed worktrees.
  handle('editor:openProject', async (projectId: string) => {
    const p = project(projectId)
    const wts = (await listWorktrees(p.repoPath)).filter((w) => !w.prunable)
    if (wts.length === 0) throw new Error('This project has no worktrees')
    const bin = await resolveTool(ctx.store.get().settings.editorCmd)
    const open = (target: string) => (bin ? run(bin, [target]) : run('open', ['-a', 'Visual Studio Code', target]))
    if (wts.length === 1) return open(wts[0].path)
    const target = await syncProjectWorkspace(p, wts, true)
    if (!target) throw new Error('Could not write the project workspace file')
    await open(target)
  })

  handle('shell:reveal', async (projectId: string, path: string) => {
    await knownWorktree(projectId, path)
    shell.showItemInFolder(path)
  })
}
