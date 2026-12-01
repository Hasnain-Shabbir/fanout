/** Filesystem side of `.code-workspace` generation. Pure Node (no Electron). Never overwrites without an explicit flag. */
import { closeSync, fsyncSync, linkSync, lstatSync, mkdirSync, openSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/** Default location: a folder the app controls (never inside a repo). */
export const defaultWorkspaceDir = (userDataDir: string) => join(userDataDir, 'workspaces')

export type TargetState = 'missing' | 'file'

/** Does the target exist? Throws for anything that is not a plain file (symlink, directory...). */
export function targetState(target: string): TargetState {
  let st
  try {
    st = lstatSync(target)
  } catch {
    return 'missing'
  }
  if (st.isSymbolicLink()) throw new Error('The target is a symlink; choose another name')
  if (!st.isFile()) throw new Error('The target exists and is not a regular file')
  return 'file'
}

/**
 * Write `content` to `target` (in an existing or creatable folder). Without `overwrite` the write fails if the
 * file exists (the temp file is hard-linked into place, which is atomic and refuses to replace). With it, the
 * file is replaced atomically via rename.
 */
export function writeWorkspaceFile(dir: string, target: string, content: string, overwrite: boolean): void {
  mkdirSync(dir, { recursive: true })
  const state = targetState(target)
  if (state === 'file' && !overwrite) throw new Error(`${target} already exists. Choose another name, or confirm the overwrite.`)
  const tmp = `${target}.wt-claude-${process.pid}.tmp`
  const fd = openSync(tmp, 'wx', 0o644)
  try {
    writeFileSync(fd, content)
    fsyncSync(fd)
  } finally {
    closeSync(fd)
  }
  try {
    if (overwrite && state === 'file') renameSync(tmp, target)
    else {
      linkSync(tmp, target) // EEXIST if someone created it in the meantime: never clobber
      unlinkSync(tmp)
    }
  } catch (e) {
    try {
      unlinkSync(tmp)
    } catch {
      /* best effort */
    }
    throw e instanceof Error && 'code' in e && (e as NodeJS.ErrnoException).code === 'EEXIST' ? new Error(`${target} already exists. Choose another name, or confirm the overwrite.`) : e
  }
}
