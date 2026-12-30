import { shell } from 'electron'
import type { FileList } from '../../shared/types'
import { listFiles } from '../git/git'
import { readWorktreeFile, writeWorktreeFile } from '../worktree/editFile'
import { assertNoRepoInside, createFile, createFolder, duplicateEntry, entryPath, renameEntry } from '../worktree/fileOps'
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

  // Explorer file operations (fileOps.ts: inside the worktree only, never `.git`, never overwrites).
  const root = async (projectId: string, path: string) => (await knownWorktree(projectId, path)).wt.path
  handle('files:createFile', async (projectId: string, path: string, rel: string, content?: string) => createFile(await root(projectId, path), rel, content))
  handle('files:createFolder', async (projectId: string, path: string, rel: string) => createFolder(await root(projectId, path), rel))
  handle('files:rename', async (projectId: string, path: string, from: string, to: string) => renameEntry(await root(projectId, path), from, to))
  handle('files:duplicate', async (projectId: string, path: string, rel: string) => duplicateEntry(await root(projectId, path), rel))
  // Delete is always the macOS Trash. If that fails the error is shown; nothing is ever removed permanently.
  handle('files:trash', async (projectId: string, path: string, rel: string) => {
    const target = entryPath(await root(projectId, path), rel)
    await assertNoRepoInside(target)
    await shell.trashItem(target)
  })
  handle('files:reveal', async (projectId: string, path: string, rel: string) => shell.showItemInFolder(entryPath(await root(projectId, path), rel)))

  // Read-only file list for the Files tab (git ls-files, no node_modules/ignored). Opening a file goes through link:open.
  handle('files:list', async (projectId: string, path: string): Promise<FileList> => {
    const { p, wt } = await knownWorktree(projectId, path)
    return listFiles(wt.path, p.repoPath)
  })
}
