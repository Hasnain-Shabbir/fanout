import type { FileList } from '../../shared/types'
import { listFiles } from '../git/git'
import { readWorktreeFile, writeWorktreeFile } from '../worktree/editFile'
import { knownWorktree } from './guards'
import { handle } from './handle'

export function registerFiles(): void {
  // Files pane editor: read and save one existing file inside the worktree (containment + atomic + stale-save check in editFile.ts).
  handle('files:read', async (projectId: string, path: string, rel: string) => {
    const { wt } = await knownWorktree(projectId, path)
    return readWorktreeFile(wt.path, rel)
  })
  handle('files:write', async (projectId: string, path: string, rel: string, content: string, mtimeMs: number, force?: boolean) => {
    const { wt } = await knownWorktree(projectId, path)
    return writeWorktreeFile(wt.path, rel, content, mtimeMs, force === true)
  })

  // Read-only file list for the Files tab (git ls-files, no node_modules/ignored). Opening a file goes through link:open.
  handle('files:list', async (projectId: string, path: string): Promise<FileList> => {
    const { p, wt } = await knownWorktree(projectId, path)
    return listFiles(wt.path, p.repoPath)
  })
}
