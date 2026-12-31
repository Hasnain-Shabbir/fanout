import { MAX_SEARCH_MATCHES, validateQuery, validateReplacement, type SearchQuery, type SearchResult } from '../../shared/search'
import { listFiles } from '../git/git'
import { replaceInFiles, searchFiles } from '../worktree/search'
import { knownWorktree } from './guards'
import { handle } from './handle'

export function registerSearch(): void {
  // The newest search of a worktree wins; an older one still running stops.
  const latest = new Map<string, number>()

  handle('search:find', async (projectId: string, path: string, query: SearchQuery, replacement?: string): Promise<SearchResult> => {
    const { p, wt } = await knownWorktree(projectId, path)
    const q = validateQuery(query)
    const to = replacement === undefined ? undefined : validateReplacement(replacement)
    const n = (latest.get(wt.path) ?? 0) + 1
    latest.set(wt.path, n)
    const { paths } = await listFiles(wt.path, p.repoPath)
    return searchFiles(wt.path, paths, q, to, () => latest.get(wt.path) !== n)
  })

  handle('search:replace', async (projectId: string, path: string, query: SearchQuery, replacement: string, targets: { path: string; mtimeMs: number }[]) => {
    const { wt } = await knownWorktree(projectId, path)
    const valid = Array.isArray(targets) && targets.length <= MAX_SEARCH_MATCHES && targets.every((t) => typeof t?.path === 'string' && typeof t.mtimeMs === 'number')
    if (!valid) throw new Error('Invalid list of files')
    return replaceInFiles(wt.path, validateQuery(query), validateReplacement(replacement), targets)
  })
}
