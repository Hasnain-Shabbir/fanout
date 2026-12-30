import { execFile } from 'node:child_process'
import { limited } from '../proc/limiter'
import { basename, dirname, join, resolve, sep } from 'node:path'
import { WORKTREE_NAME_ERROR, isWorktreeName } from '../../shared/worktreeName'
import type { BranchInfo, DiffFile, FileList, DiffMode, DiffStatus, DiffSummary, FileDiff, Worktree, WorktreeGitStatus } from '../../shared/types'
import { emptyDirs } from '../worktree/emptyDirs'

export class GitError extends Error {
  constructor(
    message: string,
    public args: string[]
  ) {
    super(message)
    this.name = 'GitError'
  }
}

/** Run git with an argument array (never a shell string). Rejects with git's stderr. */
export function git(args: string[], cwd: string): Promise<string> {
  return limited(() => gitRaw(args, cwd))
}

function gitRaw(args: string[], cwd: string): Promise<string> {
  return new Promise((resolveP, reject) => {
    execFile(
      'git',
      args,
      { cwd, maxBuffer: 16 * 1024 * 1024, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C' } },
      (err, stdout, stderr) => {
        if (err) reject(Object.assign(new GitError(stderr.trim() || err.message, args), { code: (err as { code?: unknown }).code }))
        else resolveP(stdout)
      }
    )
  })
}

export function parseWorktrees(porcelain: string): Worktree[] {
  const out: Worktree[] = []
  for (const block of porcelain.split(/\n\s*\n/)) {
    const lines = block.split('\n').filter(Boolean)
    if (!lines.length) continue
    const wt: Worktree = {
      path: '',
      branch: null,
      head: '',
      isMain: out.length === 0, // git always lists the main checkout first
      detached: false,
      locked: false,
      prunable: false
    }
    for (const line of lines) {
      const sp = line.indexOf(' ')
      const key = sp === -1 ? line : line.slice(0, sp)
      const val = sp === -1 ? '' : line.slice(sp + 1)
      if (key === 'worktree') wt.path = val
      else if (key === 'HEAD') wt.head = val
      else if (key === 'branch') wt.branch = val.replace(/^refs\/heads\//, '')
      else if (key === 'detached') wt.detached = true
      else if (key === 'locked') wt.locked = true
      else if (key === 'prunable') wt.prunable = true
    }
    if (wt.path) out.push(wt)
  }
  return out
}

export async function listWorktrees(repoPath: string): Promise<Worktree[]> {
  return parseWorktrees(await git(['worktree', 'list', '--porcelain'], repoPath))
}

/** Returns the repo toplevel if `path` is inside a git work tree, else throws. */
export async function repoToplevel(path: string): Promise<string> {
  return (await git(['rev-parse', '--show-toplevel'], path)).trim()
}

/**
 * `git init -b main` plus an empty initial commit (a repository without HEAD cannot create worktrees). Only called for a folder
 * the main process picked itself and the user confirmed. No files are added; the user's own git identity is used, never invented.
 */
export async function initRepoWithCommit(dir: string): Promise<void> {
  await git(['init', '-b', 'main'], dir)
  try {
    await git(['commit', '--allow-empty', '--no-verify', '-m', 'Initial commit'], dir)
  } catch (e) {
    throw new Error(`The repository was created, but the initial commit failed: ${e instanceof Error ? e.message : String(e)}\nSet git user.name and user.email, make one commit, then add the folder again.`)
  }
}

export async function branchInfo(repoPath: string): Promise<BranchInfo> {
  const refs = await git(['for-each-ref', '--format=%(refname:short)', 'refs/heads'], repoPath)
  const branches = refs.split('\n').filter(Boolean)
  let current: string | null = null
  try {
    current = (await git(['symbolic-ref', '--short', '-q', 'HEAD'], repoPath)).trim() || null
  } catch {
    current = null // detached HEAD
  }
  let defaultBranch: string | null = null
  try {
    const head = (await git(['symbolic-ref', '--short', 'refs/remotes/origin/HEAD'], repoPath)).trim()
    defaultBranch = head.replace(/^origin\//, '')
  } catch {
    /* no remote HEAD */
  }
  if (!defaultBranch || !branches.includes(defaultBranch)) {
    defaultBranch = ['main', 'master'].find((b) => branches.includes(b)) ?? current ?? branches[0] ?? 'main'
  }
  return { current, defaultBranch, branches }
}

export function validateWorktreeName(name: string): void {
  if (!isWorktreeName(name)) throw new Error(WORKTREE_NAME_ERROR)
}

/** Drops git's records of worktrees whose folders are gone. Only on the user's confirmed request. */
export async function pruneWorktrees(repoPath: string): Promise<void> {
  await git(['worktree', 'prune'], repoPath)
}

function validateRef(label: string, ref: string): void {
  if (!ref || ref.startsWith('-')) throw new Error(`Invalid ${label}: "${ref}"`)
}

/** Default location: sibling folder "<repo>-worktrees/<name>". */
export function defaultWorktreePath(repoPath: string, name: string, baseDir?: string): string {
  const base = baseDir ? resolve(baseDir) : join(dirname(repoPath), `${basename(repoPath)}-worktrees`)
  return join(base, name)
}

export interface AddOptions {
  repoPath: string
  name: string
  branch: string
  base: string
  useExistingBranch: boolean
  baseDir?: string
}

export async function addWorktree(opts: AddOptions): Promise<string> {
  const { repoPath, name, branch, base, useExistingBranch, baseDir } = opts
  validateWorktreeName(name)
  validateRef('branch', branch)
  if (!useExistingBranch) validateRef('base branch', base)
  const target = defaultWorktreePath(repoPath, name, baseDir)
  const repoPrefix = resolve(repoPath) + sep
  if ((resolve(target) + sep).startsWith(repoPrefix)) {
    throw new Error('Worktree location must not be inside the repository')
  }
  const args = useExistingBranch
    ? ['worktree', 'add', '--', target, branch]
    : ['worktree', 'add', '-b', branch, '--', target, base]
  await git(args, repoPath)
  return target
}

export interface RemoveOptions {
  repoPath: string
  path: string
  force: boolean
  deleteBranch: boolean
}

export async function removeWorktree(opts: RemoveOptions): Promise<{ branchWarning?: string }> {
  const { repoPath, path, force, deleteBranch } = opts
  const wts = await listWorktrees(repoPath)
  const wt = wts.find((w) => w.path === path)
  if (!wt) throw new Error('Not a worktree of this project')
  if (wt.isMain) throw new Error('Refusing to remove the main checkout')
  await git(['worktree', 'remove', ...(force ? ['--force'] : []), '--', path], repoPath)
  if (deleteBranch && wt.branch) {
    try {
      await git(['branch', '-d', '--', wt.branch], repoPath)
    } catch (e) {
      return { branchWarning: `Worktree removed, but branch not deleted: ${(e as Error).message}` }
    }
  }
  return {}
}

/** Parse `git status --porcelain=v2 --branch` (non -z): header lines start with '#', entries are 1/2/u/?. */
export function parseStatusV2(text: string): WorktreeGitStatus {
  const st: WorktreeGitStatus = { dirty: 0, ahead: 0, behind: 0, upstream: null }
  for (const line of text.split('\n')) {
    if (!line) continue
    if (line.startsWith('# branch.upstream ')) st.upstream = line.slice('# branch.upstream '.length).trim()
    else if (line.startsWith('# branch.ab ')) {
      const m = /\+(\d+) -(\d+)/.exec(line)
      if (m) {
        st.ahead = Number(m[1])
        st.behind = Number(m[2])
      }
    } else if (line[0] !== '#' && line[0] !== '!') st.dirty++
  }
  return st
}

/** Cheap status for one worktree. --no-optional-locks so polling never contends with the user's own git. */
export async function worktreeStatus(path: string): Promise<WorktreeGitStatus> {
  return parseStatusV2(await git(['--no-optional-locks', 'status', '--porcelain=v2', '--branch', '--untracked-files=normal'], path))
}

/** Status for every worktree of a repo (one `worktree list`, then bounded-parallel status calls). */
export async function repoStatuses(repoPath: string): Promise<Record<string, WorktreeGitStatus>> {
  const wts = (await listWorktrees(repoPath)).filter((w) => !w.prunable)
  const out: Record<string, WorktreeGitStatus> = {}
  const queue = [...wts]
  const worker = async () => {
    for (let w = queue.shift(); w; w = queue.shift()) {
      try {
        out[w.path] = await worktreeStatus(w.path)
      } catch {
        /* missing/locked folder: omit, the UI shows no indicator */
      }
    }
  }
  await Promise.all([worker(), worker(), worker()])
  return out
}

/**
 * Is `rel` (a path inside the worktree at `wtPath`) ignored by git? true/false, or null if git could not say.
 * Read-only (`check-ignore -q`). Used to warn that a new `.claude/settings.local.json` would show up as untracked.
 */
export async function isPathIgnored(wtPath: string, rel: string): Promise<boolean | null> {
  try {
    await git(['--no-optional-locks', 'check-ignore', '-q', '--', rel], wtPath)
    return true
  } catch (e) {
    return e instanceof GitError && /fatal|not a git/i.test(e.message) ? null : false // exit 1 = not ignored
  }
}

export interface CopyCandidate {
  name: string
  dir: boolean
}

/** Top-level names we never suggest: build output, dependencies, caches (big, rebuilt, not config). */
const NOT_CONFIG = new Set(['.git', 'node_modules', 'dist', 'build', 'out', 'coverage', '.next', '.nuxt', '.turbo', '.cache', '.parcel-cache', 'target', 'vendor', 'tmp', 'temp', 'log', 'logs', '.venv', 'venv', '__pycache__', '.idea', '.DS_Store'])

/**
 * Parse `git status --porcelain=v1 --ignored -z` output into top-level untracked or ignored names. A folder that is
 * partly tracked (e.g. `.claude/` with a tracked commands folder and an untracked settings.local.json) is reported
 * through its top-level name, because copying it never overwrites what git already checked out.
 */
export function parseCopyCandidates(porcelainZ: string): CopyCandidate[] {
  const seen = new Map<string, boolean>()
  for (const entry of porcelainZ.split('\0')) {
    const m = /^(\?\?|!!) (.+)$/.exec(entry)
    if (!m) continue
    const path = m[2]
    const first = path.split('/')[0]
    if (!first || NOT_CONFIG.has(first)) continue
    const dir = path.includes('/')
    seen.set(first, (seen.get(first) ?? false) || dir)
  }
  return [...seen].map(([name, dir]) => ({ name, dir })).sort((a, b) => a.name.localeCompare(b.name)).slice(0, 60)
}

/** Read-only: what in the main checkout is untracked or ignored (candidates for "copy into new worktrees"). */
export async function copyCandidates(repoPath: string): Promise<CopyCandidate[]> {
  const out = await git(['--no-optional-locks', 'status', '--porcelain=v1', '--ignored=traditional', '--untracked-files=normal', '-z'], repoPath)
  return parseCopyCandidates(out)
}

// ---- Diff (read-only; powers the diff pane) ----

const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904'
export const MAX_DIFF_FILES = 500
export const MAX_PATCH_BYTES = 1024 * 1024

/** `git diff --name-status -z -M` -> status per path (renames carry the old path). */
export function parseNameStatus(z: string): { path: string; oldPath?: string; status: DiffStatus }[] {
  const t = z.split('\0')
  const out: { path: string; oldPath?: string; status: DiffStatus }[] = []
  for (let i = 0; i < t.length; ) {
    const code = t[i++]
    if (!code) continue
    const k = code[0]
    if (k === 'R' || k === 'C') {
      const oldPath = t[i++]
      const path = t[i++]
      if (path) out.push({ path, oldPath, status: 'R' })
    } else {
      const path = t[i++]
      if (path) out.push({ path, status: k === 'A' || k === 'D' || k === 'T' ? k : 'M' })
    }
  }
  return out
}

/** `git diff --numstat -z -M` -> line counts per (new) path; binary files report null. */
export function parseNumstat(z: string): Map<string, { added: number | null; deleted: number | null }> {
  const t = z.split('\0')
  const m = new Map<string, { added: number | null; deleted: number | null }>()
  const num = (s: string) => (s === '-' ? null : Number(s))
  for (let i = 0; i < t.length; i++) {
    const h = /^(\d+|-)\t(\d+|-)\t([^]*)$/.exec(t[i])
    if (!h) continue
    let path = h[3]
    if (path === '') {
      i += 2 // rename: "A\tD\t\0old\0new"
      path = t[i]
    }
    if (path) m.set(path, { added: num(h[1]), deleted: num(h[2]) })
  }
  return m
}

/** Combine status + counts + untracked paths into the file list (sorted by path, capped). */
export function buildDiffFiles(nameStatus: ReturnType<typeof parseNameStatus>, numstat: ReturnType<typeof parseNumstat>, untracked: string[]): { files: DiffFile[]; truncated: boolean } {
  const files: DiffFile[] = nameStatus.map((f) => ({ ...f, added: numstat.get(f.path)?.added ?? null, deleted: numstat.get(f.path)?.deleted ?? null }))
  const known = new Set(files.map((f) => f.path))
  for (const path of untracked) if (!known.has(path)) files.push({ path, status: 'U', added: null, deleted: null })
  files.sort((a, b) => a.path.localeCompare(b.path))
  return { files: files.slice(0, MAX_DIFF_FILES), truncated: files.length > MAX_DIFF_FILES }
}

/** Like `git()` but treats exit code 1 as success (`git diff --no-index` exits 1 when the files differ). */
function gitDiffRun(args: string[], cwd: string): Promise<string> {
  return limited(() => gitDiffRunRaw(args, cwd))
}

function gitDiffRunRaw(args: string[], cwd: string): Promise<string> {
  return new Promise((resolveP, reject) => {
    execFile('git', args, { cwd, maxBuffer: 16 * 1024 * 1024, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C' } }, (err, stdout, stderr) => {
      const code: unknown = (err as { code?: unknown } | null)?.code // exit status for a process that ran and failed
      if (err && code !== 1) reject(Object.assign(new GitError(stderr.trim() || err.message, args), { code }))
      else resolveP(stdout)
    })
  })
}

/** What the diff starts from: HEAD (or the empty tree in a repo without commits), or the merge-base with the default branch. */
export async function diffBase(wtPath: string, repoPath: string, mode: DiffMode): Promise<{ rev: string; baseLabel: string | null }> {
  let head: string | null = null
  try {
    head = (await git(['--no-optional-locks', 'rev-parse', '--verify', '-q', 'HEAD'], wtPath)).trim()
  } catch {
    head = null
  }
  if (!head) return { rev: EMPTY_TREE, baseLabel: null }
  if (mode === 'changes') return { rev: head, baseLabel: null }
  const base = (await branchInfo(repoPath)).defaultBranch
  try {
    const mb = (await git(['--no-optional-locks', 'merge-base', 'HEAD', base], wtPath)).trim()
    return { rev: mb || head, baseLabel: base }
  } catch {
    return { rev: head, baseLabel: base } // unrelated histories: fall back to HEAD
  }
}

export async function diffSummary(wtPath: string, repoPath: string, mode: DiffMode): Promise<DiffSummary> {
  const { rev, baseLabel } = await diffBase(wtPath, repoPath, mode)
  const g = (a: string[]) => git(['--no-optional-locks', ...a], wtPath)
  const [ns, num, others] = await Promise.all([
    g(['diff', '--name-status', '-z', '-M', rev, '--']),
    g(['diff', '--numstat', '-z', '-M', rev, '--']),
    g(['ls-files', '--others', '--exclude-standard', '-z'])
  ])
  const { files, truncated } = buildDiffFiles(parseNameStatus(ns), parseNumstat(num), others.split('\0').filter(Boolean))
  return { mode, baseLabel, from: rev === EMPTY_TREE ? '(empty)' : rev.slice(0, 8), files, truncated }
}

/** One file's unified diff. `file` must come from `diffSummary` (the caller checks that), never straight from the renderer. */
export async function fileDiff(wtPath: string, repoPath: string, mode: DiffMode, file: DiffFile): Promise<FileDiff> {
  let out: string
  if (file.status === 'U') {
    out = await gitDiffRun(['--no-optional-locks', 'diff', '--no-index', '--no-color', '--no-ext-diff', '-U3', '--', '/dev/null', file.path], wtPath)
  } else {
    const { rev } = await diffBase(wtPath, repoPath, mode)
    const paths = file.oldPath ? [file.oldPath, file.path] : [file.path]
    out = await git(['--no-optional-locks', 'diff', '--no-color', '--no-ext-diff', '-M', '-U3', rev, '--', ...paths], wtPath)
  }
  const truncated = out.length > MAX_PATCH_BYTES
  const patch = truncated ? out.slice(0, MAX_PATCH_BYTES) : out
  return { patch, binary: /^Binary files .* differ$/m.test(patch) || /^GIT binary patch/m.test(patch), truncated }
}

export const MAX_LIST_FILES = 30000

/** Every tracked file plus untracked-not-ignored ones (so node_modules and build output never show), relative paths, sorted. Read-only. */
export async function listFiles(wtPath: string, repoPath: string): Promise<FileList> {
  const g = (a: string[]) => git(['--no-optional-locks', ...a], wtPath)
  const [all, summary, skipped] = await Promise.all([
    g(['ls-files', '--cached', '--others', '--exclude-standard', '-z']),
    diffSummary(wtPath, repoPath, 'changes').catch(() => null),
    g(['ls-files', '--others', '--ignored', '--exclude-standard', '--directory', '-z']).catch(() => '')
  ])
  const seen = [...new Set(all.split('\0').filter(Boolean))].sort()
  const status: Record<string, DiffStatus> = {}
  for (const f of summary?.files ?? []) status[f.path] = f.status
  // Deleted files are no longer on disk but still in the index: keep them visible (with their D badge) so nothing hides.
  const ignored = new Set(skipped.split('\0').filter((p) => p.endsWith('/')).map((p) => p.slice(0, -1)))
  return { dirs: await emptyDirs(wtPath, seen, ignored), paths: seen.slice(0, MAX_LIST_FILES), truncated: seen.length > MAX_LIST_FILES, status }
}
