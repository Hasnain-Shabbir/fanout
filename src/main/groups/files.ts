/**
 * Editing files inside ONE group folder. Pure Node (no Electron). Every path is validated by `shared/groupFiles.ts`, every
 * existing component is lstat-checked (a symlink anywhere refuses the operation), writes are atomic, and a write made from a
 * stale read is refused (Claude sessions write LOG/IMPLEMENTED while you edit).
 */
import { closeSync, constants, existsSync, fsyncSync, lstatSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, rmSync, writeSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { GROUP_FILE_MAX_BYTES, GROUP_FILE_MAX_DEPTH, isGroupFileEditable, validateGroupFilePath } from '../../shared/groupFiles'

export interface GroupFileEntry {
  rel: string
  size: number
  mtimeMs: number
  editable: boolean
}
export interface GroupFileContent {
  content: string
  mtimeMs: number
  editable: boolean
}

export const CHANGED_ON_DISK = 'CHANGED_ON_DISK'
const MAX_ENTRIES = 500

function safePath(dir: string, relRaw: string): { rel: string; abs: string } {
  const v = validateGroupFilePath(relRaw)
  if (!v.ok) throw new Error(v.error)
  if (lstatSync(dir).isSymbolicLink()) throw new Error('The group folder is a symlink')
  let cur = dir
  for (const part of v.value.split('/')) {
    cur = join(cur, part)
    if (existsSync(cur) && lstatSync(cur).isSymbolicLink()) throw new Error('Refusing to follow a symlink')
  }
  return { rel: v.value, abs: cur }
}

/** Text files of the folder (regular files only, bounded). Read-only ones are listed too, flagged `editable: false`. */
export function listGroupFiles(dir: string): GroupFileEntry[] {
  const out: GroupFileEntry[] = []
  const walk = (abs: string, rel: string, depth: number) => {
    if (depth > GROUP_FILE_MAX_DEPTH || out.length >= MAX_ENTRIES) return
    for (const d of readdirSync(abs, { withFileTypes: true })) {
      if (out.length >= MAX_ENTRIES) return
      const r = rel ? `${rel}/${d.name}` : d.name
      if (d.isDirectory()) walk(join(abs, d.name), r, depth + 1)
      else if (d.isFile() && validateGroupFilePath(r).ok) {
        const st = lstatSync(join(abs, d.name))
        out.push({ rel: r, size: st.size, mtimeMs: st.mtimeMs, editable: isGroupFileEditable(r) })
      }
    }
  }
  if (existsSync(dir) && !lstatSync(dir).isSymbolicLink()) walk(dir, '', 1)
  return out.sort((a, b) => a.rel.localeCompare(b.rel))
}

export function readGroupFile(dir: string, relRaw: string): GroupFileContent {
  const { rel, abs } = safePath(dir, relRaw)
  const st = lstatSync(abs)
  if (!st.isFile()) throw new Error('Not a regular file')
  if (st.size > GROUP_FILE_MAX_BYTES) throw new Error('File is too large to edit here')
  const buf = readFileSync(abs)
  if (buf.includes(0)) throw new Error('Not a text file')
  return { content: buf.toString('utf8'), mtimeMs: st.mtimeMs, editable: isGroupFileEditable(rel) }
}

function writeAtomic(abs: string, content: string): void {
  const tmp = `${abs}.${process.pid}.tmp`
  const fd = openSync(tmp, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL, 0o644)
  try {
    writeSync(fd, content)
    fsyncSync(fd)
  } finally {
    closeSync(fd)
  }
  renameSync(tmp, abs)
}

function checkContent(content: unknown): string {
  if (typeof content !== 'string') throw new Error('Content must be text')
  if (Buffer.byteLength(content, 'utf8') > GROUP_FILE_MAX_BYTES) throw new Error('File is too large to edit here')
  return content
}

/** Save over an existing file. `expectedMtimeMs` is what the editor loaded; if the file changed since, nothing is written. */
export function writeGroupFile(dir: string, relRaw: string, contentRaw: string, expectedMtimeMs: number, force = false): number {
  const content = checkContent(contentRaw)
  const { rel, abs } = safePath(dir, relRaw)
  if (!isGroupFileEditable(rel)) throw new Error('This file is read-only')
  if (!lstatSync(abs).isFile()) throw new Error('Not a regular file')
  if (!force && lstatSync(abs).mtimeMs !== expectedMtimeMs) throw new Error(CHANGED_ON_DISK)
  writeAtomic(abs, content)
  return lstatSync(abs).mtimeMs
}

/** New file (and any missing folders). Never overwrites. */
export function createGroupFile(dir: string, relRaw: string, contentRaw = ''): GroupFileEntry {
  const content = checkContent(contentRaw)
  const { rel, abs } = safePath(dir, relRaw)
  if (!isGroupFileEditable(rel)) throw new Error('Files here are read-only')
  if (existsSync(abs)) throw new Error('A file with that name already exists')
  mkdirSync(dirname(abs), { recursive: true })
  safePath(dir, rel) // re-check the chain now that the folders exist
  writeAtomic(abs, content)
  const st = lstatSync(abs)
  return { rel, size: st.size, mtimeMs: st.mtimeMs, editable: true }
}

export function deleteGroupFile(dir: string, relRaw: string): void {
  const { rel, abs } = safePath(dir, relRaw)
  if (!isGroupFileEditable(rel)) throw new Error('This file is read-only')
  if (!lstatSync(abs).isFile()) throw new Error('Not a regular file')
  rmSync(abs)
}
