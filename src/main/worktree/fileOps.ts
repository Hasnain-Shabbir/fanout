/**
 * Create, rename, move, duplicate and locate entries inside one worktree (the Explorer). Pure Node (no Electron). Every
 * folder on the way is lstat-ed (symlinked folders are refused), `.git` is never touched and nothing is ever overwritten.
 * Deleting is not here: main moves `entryPath()` to the macOS Trash.
 */
import { constants, existsSync, lstatSync, mkdirSync, realpathSync, renameSync, writeFileSync, type Stats } from 'node:fs'
import { cp, lstat, readdir } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'
import { isGitName, relPathError } from '../../shared/fileNames'
import { EDIT_MAX_BYTES } from './editFile'

const COPY_MAX_ENTRIES = 5000
const COPY_MAX_BYTES = 200 * 1024 * 1024
/** How far a folder is searched for a repo inside it before it may be moved or trashed. */
const REPO_SCAN_MAX = 20_000

const stat = (path: string): Stats | null => {
  try {
    return lstatSync(path)
  } catch {
    return null
  }
}

/** The absolute folder of `parts`, every step a real folder. Missing steps are made only when `create` is set. */
function folder(root: string, parts: string[], create: boolean): string {
  let dir = realpathSync(root)
  for (const part of parts) {
    dir = join(dir, part)
    let st = stat(dir)
    if (!st && create) {
      mkdirSync(dir)
      st = stat(dir)
    }
    if (!st) throw new Error('That folder no longer exists')
    if (!st.isDirectory()) throw new Error(st.isSymbolicLink() ? 'Linked folders cannot be changed here' : `"${part}" is a file, not a folder`)
  }
  return dir
}

function split(rel: string): { parents: string[]; name: string } {
  const bad = relPathError(rel)
  if (bad) throw new Error(bad)
  const parts = rel.split('/')
  return { parents: parts.slice(0, -1), name: parts[parts.length - 1] }
}

/** The absolute path of an existing entry inside the worktree. A link is the link itself, never its target. */
export function entryPath(root: string, rel: string): string {
  const { parents, name } = split(rel)
  const path = join(folder(root, parents, false), name)
  if (!stat(path)) throw new Error('That file no longer exists')
  return path
}

/** Refuses a folder that holds a repository or linked worktree: moving or trashing it would break that one's `.git`. */
export async function assertNoRepoInside(path: string): Promise<void> {
  if (!stat(path)?.isDirectory()) return
  const queue = [path]
  let seen = 0
  while (queue.length) {
    const dir = queue.pop() as string
    for (const e of await readdir(dir, { withFileTypes: true })) {
      if (isGitName(e.name)) throw new Error('That folder holds a git repository or worktree, so it is left alone')
      if (++seen > REPO_SCAN_MAX) throw new Error('That folder is too large to change here')
      if (e.isDirectory() && e.name !== 'node_modules') queue.push(join(dir, e.name))
    }
  }
}

function newPath(root: string, rel: string): string {
  const { parents, name } = split(rel)
  const path = join(folder(root, parents, true), name)
  if (stat(path)) throw new Error(`"${name}" already exists`)
  return path
}

export function createFile(root: string, rel: string, content: unknown = ''): void {
  if (typeof content !== 'string') throw new Error('Content must be text')
  if (Buffer.byteLength(content, 'utf8') > EDIT_MAX_BYTES) throw new Error('File is too large to create here')
  writeFileSync(newPath(root, rel), content, { flag: 'wx' })
}

export function createFolder(root: string, rel: string): void {
  mkdirSync(newPath(root, rel))
}

/** Rename or move. Only a change of letter case may land on an existing name (it is the same entry). */
export async function renameEntry(root: string, fromRel: string, toRel: string): Promise<void> {
  const from = entryPath(root, fromRel)
  const { parents, name } = split(toRel)
  if (fromRel === toRel) return
  if (toRel.toLowerCase().startsWith(`${fromRel.toLowerCase()}/`)) throw new Error('A folder cannot be moved into itself')
  await assertNoRepoInside(from)
  const to = join(folder(root, parents, false), name)
  const there = stat(to)
  const caseOnly = fromRel.toLowerCase() === toRel.toLowerCase() && there?.ino === lstatSync(from).ino
  if (there && !caseOnly) throw new Error(`"${name}" already exists`)
  renameSync(from, to)
}

function copyName(dir: string, name: string, isDir: boolean): string {
  const ext = isDir ? '' : extname(name)
  const stem = name.slice(0, name.length - ext.length)
  for (let n = 1; n < 1000; n++) {
    const next = `${stem} copy${n === 1 ? '' : ` ${n}`}${ext}`
    if (!existsSync(join(dir, next)) && !stat(join(dir, next))) return next
  }
  throw new Error('Too many copies already')
}

async function assertSmallEnough(path: string): Promise<void> {
  const queue = [path]
  let entries = 0
  let bytes = 0
  while (queue.length) {
    const next = queue.pop() as string
    const st = await lstat(next)
    if (++entries > COPY_MAX_ENTRIES || (bytes += st.isFile() ? st.size : 0) > COPY_MAX_BYTES) throw new Error('Too large to duplicate here')
    if (st.isDirectory()) for (const n of await readdir(next)) if (!isGitName(n)) queue.push(join(next, n))
  }
}

/** Copy an entry beside itself as "name copy". Links are copied as links; `.git` is skipped. Returns the new relative path. */
export async function duplicateEntry(root: string, rel: string): Promise<string> {
  const from = entryPath(root, rel)
  const { parents, name } = split(rel)
  await assertSmallEnough(from)
  const dir = folder(root, parents, false)
  const next = copyName(dir, name, lstatSync(from).isDirectory())
  await cp(from, join(dir, next), { recursive: true, force: false, errorOnExist: true, verbatimSymlinks: true, mode: constants.COPYFILE_EXCL, filter: (src) => !isGitName(basename(src)) })
  return [...parents, next].join('/')
}
