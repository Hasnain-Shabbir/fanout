import { createGroupFile, deleteGroupFile, listGroupFiles, readGroupFile, writeGroupFile } from '../groups/files'
import { groupFolder, groupOf } from './groupLookup'
import { handle } from './handle'

export function registerGroupFiles(): void {
  // Group files pane: only files inside this group's own folder (see groups/files.ts); the renderer sends a group id and a relative path.
  handle('groups:files', (id: string) => listGroupFiles(groupFolder(groupOf(id))))
  handle('groups:fileRead', (id: string, rel: string) => readGroupFile(groupFolder(groupOf(id)), rel))
  handle('groups:fileWrite', (id: string, rel: string, content: string, mtimeMs: number, force?: boolean) =>
    writeGroupFile(groupFolder(groupOf(id)), rel, content, Number(mtimeMs), force === true)
  )
  handle('groups:fileCreate', (id: string, rel: string, content?: string) => createGroupFile(groupFolder(groupOf(id)), rel, content))
  handle('groups:fileDelete', (id: string, rel: string) => deleteGroupFile(groupFolder(groupOf(id)), rel))
}
