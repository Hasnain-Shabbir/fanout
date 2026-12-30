/**
 * Read and save ONE existing text file inside a worktree (the Files pane editor). Pure Node (no Electron). The path goes
 * through `resolveInsideWorktree` (realpath containment, regular file), `.git` is refused, writes are atomic and keep the
 * file mode, and a save made from a stale read is refused. Never creates, renames or deletes files (that is `fileOps.ts`).
 */
import { chmodSync, closeSync, constants, fsyncSync, lstatSync, openSync, readFileSync, renameSync, rmSync, writeSync } from 'node:fs'
import { relative, sep } from 'node:path'
import { isGitName } from '../../shared/fileNames'
import { resolveInsideWorktree } from '../links/links'

export const EDIT_MAX_BYTES = 1024 * 1024
export const CHANGED_ON_DISK = 'CHANGED_ON_DISK'

export interface WorktreeFile {
  content: string
  mtimeMs: number
}

function resolve(root: string, rel: string): string {
  const real = resolveInsideWorktree(root, rel)
  if (!real) throw new Error('That file is not inside this worktree')
  const inside = relative(root, real)
  if (inside.split(sep).some(isGitName)) throw new Error('Files inside .git are not editable here')
  return real
}

export function readWorktreeFile(root: string, rel: string): WorktreeFile {
  const real = resolve(root, rel)
  const st = lstatSync(real)
  if (st.size > EDIT_MAX_BYTES) throw new Error('File is too large to edit here')
  const buf = readFileSync(real)
  if (buf.includes(0)) throw new Error('Not a text file')
  return { content: buf.toString('utf8'), mtimeMs: st.mtimeMs }
}

/** Overwrite an existing file. Returns the new mtime. Nothing is written if the file changed since `expectedMtimeMs` (unless `force`). */
export function writeWorktreeFile(root: string, rel: string, content: unknown, expectedMtimeMs: unknown, force = false): number {
  if (typeof content !== 'string') throw new Error('Content must be text')
  if (Buffer.byteLength(content, 'utf8') > EDIT_MAX_BYTES) throw new Error('File is too large to edit here')
  const real = resolve(root, rel)
  const st = lstatSync(real)
  if (!force && st.mtimeMs !== expectedMtimeMs) throw new Error(CHANGED_ON_DISK)
  const tmp = `${real}.${process.pid}.tmp`
  const fd = openSync(tmp, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL, 0o600)
  try {
    writeSync(fd, content)
    fsyncSync(fd)
  } catch (e) {
    closeSync(fd)
    rmSync(tmp, { force: true })
    throw e
  }
  closeSync(fd)
  try {
    chmodSync(tmp, st.mode & 0o7777)
    renameSync(tmp, real)
  } catch (e) {
    rmSync(tmp, { force: true })
    throw e
  }
  return lstatSync(real).mtimeMs
}
