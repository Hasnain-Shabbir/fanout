import { open, readdir, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { LatestReply, SessionMeta, SessionUsage } from '../../shared/types'

/**
 * Read-only reader for Claude Code's session history (`<base>/<encoded-cwd>/<session-id>.jsonl`).
 * The format is not a public contract, so everything here is defensive: nothing throws for a bad
 * file (it becomes "(unreadable session)"), files are never loaded whole, nothing is written, and
 * session text is never logged. No Electron imports: pure Node, unit-tested with fixture dirs.
 */

export const UNREADABLE_TITLE = '(unreadable session)'
export const NO_PROMPT_TITLE = '(no prompt)'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const isSessionId = (s: unknown): s is string => typeof s === 'string' && UUID_RE.test(s)

/** Default base dir; FANOUT_SESSIONS_DIR overrides it (tests only, so the real dir is never read). */
export function defaultSessionsDir(env: NodeJS.ProcessEnv = process.env): string {
  return env.FANOUT_SESSIONS_DIR || join(homedir(), '.claude', 'projects')
}

/**
 * Verified on this machine by listing ~/.claude/projects directory names: every character that is
 * not [A-Za-z0-9] becomes "-" ("/" and "." as the spec says, but also "_": `/var/folders/_9/x` ->
 * `-var-folders--9-x`). Case is preserved.
 */
export function encodeProjectPath(p: string): string {
  return p.replace(/[^A-Za-z0-9]/g, '-')
}

/** Encodings to try, most likely first: the verified rule, then the narrower spec variants. */
export function candidateDirNames(p: string): string[] {
  return [...new Set([encodeProjectPath(p), p.replace(/[/.]/g, '-'), p.replace(/\//g, '-')])]
}

/** macOS reports /var/... and /private/var/... for the same place; compare without that prefix. */
const normCwd = (p: string) => p.replace(/^\/private(?=\/)/, '').replace(/\/+$/, '')

// ---- bounded streaming ----

const HEAD_BYTES = 512 * 1024 // max we read looking for the first user message
const CHUNK = 256 * 1024
const LINE_WINDOW = 4096 // per line, only the first bytes are inspected for the entry type
const TITLE_MAX = 80

/** Complete lines from the start of the file, reading at most `maxBytes`. A line cut by the cap is dropped. */
async function readHeadLines(path: string, size: number, maxBytes: number): Promise<string[]> {
  const fh = await open(path, 'r')
  try {
    const want = Math.min(size, maxBytes)
    const buf = Buffer.alloc(want)
    const { bytesRead } = await fh.read(buf, 0, want, 0)
    const parts = buf.subarray(0, bytesRead).toString('utf8').split('\n')
    if (bytesRead < size) parts.pop() // the last piece may be cut off by the cap
    return parts.filter((l) => l.length > 0)
  } finally {
    await fh.close()
  }
}

/** Text of a user entry's content (string, or the text blocks of an array). */
export function userText(content: unknown): string {
  if (typeof content === 'string') return content
  if (Array.isArray(content)) {
    return content
      .map((b) => (b && typeof b === 'object' && (b as { type?: unknown }).type === 'text' && typeof (b as { text?: unknown }).text === 'string' ? (b as { text: string }).text : ''))
      .filter(Boolean)
      .join(' ')
  }
  return ''
}

/** Wrapper noise Claude Code injects as "user" entries; not something the person typed. */
export function isNoise(t: string): boolean {
  const s = t.trimStart()
  return s === '' || s.startsWith('<') || s.startsWith('Caveat:') || s.startsWith('[Request interrupted')
}

export function truncateTitle(t: string): string {
  const s = t.replace(/\s+/g, ' ').trim()
  return s.length > TITLE_MAX ? s.slice(0, TITLE_MAX - 1).trimEnd() + '…' : s
}

export interface HeadInfo {
  title: string | null
  cwd: string | null
  /** At least one line parsed as JSON. False for a non-empty file means the file is not JSONL we understand. */
  parsed: boolean
}

/** Pure: first real user prompt + recorded cwd from the first lines. Never throws. */
export function parseHead(lines: string[]): HeadInfo {
  let title: string | null = null
  let cwd: string | null = null
  let parsed = false
  for (const line of lines) {
    let o: unknown
    try {
      o = JSON.parse(line)
    } catch {
      continue
    }
    if (!o || typeof o !== 'object') continue
    parsed = true
    const e = o as { type?: unknown; cwd?: unknown; isMeta?: unknown; isSidechain?: unknown; message?: { role?: unknown; content?: unknown } }
    if (cwd === null && typeof e.cwd === 'string') cwd = e.cwd
    if (title === null && e.type === 'user' && e.isMeta !== true && e.isSidechain !== true && (e.message?.role === undefined || e.message.role === 'user')) {
      const t = userText(e.message?.content)
      if (!isNoise(t)) title = truncateTitle(t)
    }
    if (title !== null && cwd !== null) break
  }
  return { title, cwd, parsed }
}

/**
 * Classify one line from its first LINE_WINDOW bytes only: a user/assistant entry counts as a
 * message, tool results (user entries that carry a tool_result block) do not.
 */
export function countsAsMessage(window: string): boolean {
  if (!/"type"\s*:\s*"(user|assistant)"/.test(window)) return false
  return !/"type"\s*:\s*"tool_result"/.test(window)
}

/**
 * Count messages by streaming the whole file in fixed chunks, keeping only the first LINE_WINDOW
 * bytes of each line. Memory stays O(CHUNK) however large the file or a single line is.
 */
export async function countMessages(path: string): Promise<number> {
  const fh = await open(path, 'r')
  try {
    const buf = Buffer.alloc(CHUNK)
    let count = 0
    let head: Buffer[] = []
    let headLen = 0
    const endLine = () => {
      if (headLen > 0 && countsAsMessage(Buffer.concat(head, headLen).toString('latin1'))) count++
      head = []
      headLen = 0
    }
    for (let pos = 0; ; ) {
      const { bytesRead } = await fh.read(buf, 0, CHUNK, pos)
      if (bytesRead === 0) break
      pos += bytesRead
      const view = buf.subarray(0, bytesRead)
      let i = 0
      while (i < view.length) {
        const nl = view.indexOf(10, i)
        const end = nl === -1 ? view.length : nl
        const take = Math.min(LINE_WINDOW - headLen, end - i)
        if (take > 0) {
          head.push(Buffer.from(view.subarray(i, i + take))) // copy: buf is reused by the next read
          headLen += take
        }
        if (nl === -1) break // line continues in the next chunk
        endLine()
        i = nl + 1
      }
    }
    endLine()
    return count
  } finally {
    await fh.close()
  }
}

// ---- listing ----

export interface ListOptions {
  baseDir: string
  /** Newest N files only (bounds work for projects with huge histories). */
  limit?: number
}

const cache = new Map<string, { sig: string; meta: SessionMeta | null }>()

async function readOne(file: string, id: string, mtimeMs: number, size: number, worktreePath: string): Promise<SessionMeta | null> {
  const sig = `${mtimeMs}:${size}:${worktreePath}`
  const hit = cache.get(file)
  if (hit && hit.sig === sig) return hit.meta
  let meta: SessionMeta | null
  try {
    if (size === 0) {
      meta = null // empty placeholder file: nothing to resume
    } else {
      const head = parseHead(await readHeadLines(file, size, HEAD_BYTES))
      if (head.cwd !== null && normCwd(head.cwd) !== normCwd(worktreePath)) {
        meta = null // same encoded dir name, different real path (e.g. /a/b-c vs /a/b/c)
      } else if (!head.parsed && size <= HEAD_BYTES) {
        meta = { id, title: UNREADABLE_TITLE, updatedAt: mtimeMs, messageCount: 0, unreadable: true }
      } else {
        // Either the head parsed, or the file is bigger than the head cap (a huge first line, e.g. a pasted log):
        // then the head can't tell us anything, so let the streamed count decide whether it is a real session.
        const messageCount = await countMessages(file)
        if (!head.parsed && messageCount === 0) meta = { id, title: UNREADABLE_TITLE, updatedAt: mtimeMs, messageCount: 0, unreadable: true }
        else meta = messageCount === 0 && head.title === null ? null : { id, title: head.title ?? NO_PROMPT_TITLE, updatedAt: mtimeMs, messageCount, unreadable: false }
      }
    }
  } catch {
    meta = { id, title: UNREADABLE_TITLE, updatedAt: mtimeMs, messageCount: 0, unreadable: true }
  }
  cache.set(file, { sig, meta })
  return meta
}

interface SessionFile {
  file: string
  id: string
  mtimeMs: number
  size: number
}

/** Session files for a worktree path (all candidate dir encodings), unsorted. Never follows symlinks. Never throws. */
async function collectSessionFiles(worktreePath: string, baseDir: string): Promise<SessionFile[]> {
  const files: SessionFile[] = []
  for (const name of candidateDirNames(worktreePath)) {
    const dir = join(baseDir, name)
    let entries
    try {
      entries = await readdir(dir, { withFileTypes: true })
    } catch {
      continue // dir does not exist for this encoding
    }
    for (const e of entries) {
      if (!e.isFile() || !e.name.endsWith('.jsonl')) continue // isFile() is false for symlinks: never followed
      const id = e.name.slice(0, -'.jsonl'.length)
      if (!isSessionId(id) || files.some((f) => f.id === id)) continue
      try {
        const st = await stat(join(dir, e.name))
        files.push({ file: join(dir, e.name), id, mtimeMs: st.mtimeMs, size: st.size })
      } catch {
        /* vanished between readdir and stat */
      }
    }
  }
  return files
}

/** Sessions for this exact worktree path, newest first. Missing dir = no sessions. Never throws. */
export async function listSessions(worktreePath: string, opts: ListOptions): Promise<SessionMeta[]> {
  const files = await collectSessionFiles(worktreePath, opts.baseDir)
  files.sort((a, b) => b.mtimeMs - a.mtimeMs)
  const metas = await Promise.all(files.slice(0, opts.limit ?? 100).map((f) => readOne(f.file, f.id, f.mtimeMs, f.size, worktreePath)))
  return metas.filter((m): m is SessionMeta => m !== null).sort((a, b) => b.updatedAt - a.updatedAt)
}

export function clearSessionCache(): void {
  cache.clear()
}

/** Complete lines from the end of a file, reading at most `maxBytes`. */
async function readTailLines(path: string, size: number, maxBytes: number): Promise<string[]> {
  const fh = await open(path, 'r')
  try {
    const start = Math.max(0, size - maxBytes)
    const buf = Buffer.alloc(size - start)
    const { bytesRead } = await fh.read(buf, 0, buf.length, start)
    const lines = buf.subarray(0, bytesRead).toString('utf8').split('\n')
    if (start > 0) lines.shift() // first piece is cut mid-line
    return lines.filter((l) => l.length > 0)
  } finally {
    await fh.close()
  }
}

/** The newest lines of one session of this worktree, or null. `truncated`: the file is longer than what was read. */
export async function sessionLines(worktreePath: string, baseDir: string, id: string, maxBytes: number): Promise<{ lines: string[]; truncated: boolean } | null> {
  const f = (await collectSessionFiles(worktreePath, baseDir)).find((x) => x.id === id)
  return f ? { lines: await readTailLines(f.file, f.size, maxBytes), truncated: f.size > maxBytes } : null
}

// ---- latest reply (read-only, bounded tail read) ----

const TAIL_BYTES = 2 * 1024 * 1024 // newest part of the file we look at
const REPLY_MAX_CHARS = 200_000

function assistantText(content: unknown): string {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content
    .map((b) => (b && typeof b === 'object' && (b as { type?: unknown }).type === 'text' && typeof (b as { text?: unknown }).text === 'string' ? (b as { text: string }).text : ''))
    .filter(Boolean)
    .join('\n\n')
}

/**
 * Pure: the assistant text since the last real user prompt, from complete JSONL lines (oldest first).
 * Tool results arrive as "user" entries but are not prompts; sidechain (subagent) entries are skipped.
 * `complete` is false when no prompt was found (the reply may start before the lines we have).
 */
export function parseLatestReply(lines: string[]): { text: string; prompt: string; complete: boolean } | null {
  const parts: string[] = []
  let prompt = ''
  let complete = false
  for (let i = lines.length - 1; i >= 0; i--) {
    let e: unknown
    try {
      e = JSON.parse(lines[i])
    } catch {
      continue
    }
    if (!e || typeof e !== 'object') continue
    const o = e as { type?: unknown; isSidechain?: unknown; message?: { content?: unknown } }
    if (o.isSidechain === true) continue
    if (o.type === 'assistant') {
      const t = assistantText(o.message?.content).trim()
      if (t) parts.push(t)
    } else if (o.type === 'user') {
      const t = userText(o.message?.content)
      if (!isNoise(t)) {
        prompt = truncateTitle(t)
        complete = true
        break
      }
    }
  }
  if (parts.length === 0) return null
  return { text: parts.reverse().join('\n\n'), prompt, complete }
}

/** Newest reply of the newest session for this worktree, or null. Never throws; never writes; never logs text. */
export async function latestReply(worktreePath: string, baseDir: string): Promise<LatestReply | null> {
  try {
    const files = await collectSessionFiles(worktreePath, baseDir)
    files.sort((a, b) => b.mtimeMs - a.mtimeMs)
    for (const f of files.slice(0, 5)) {
      if (f.size === 0) continue
      const r = parseLatestReply(await readTailLines(f.file, f.size, TAIL_BYTES))
      if (!r) continue
      const tooLong = r.text.length > REPLY_MAX_CHARS
      return {
        sessionId: f.id,
        updatedAt: f.mtimeMs,
        prompt: r.prompt,
        text: tooLong ? r.text.slice(0, REPLY_MAX_CHARS) : r.text,
        truncated: tooLong || !r.complete
      }
    }
  } catch {
    /* unreadable: treated as "no reply" */
  }
  return null
}

// ---- token usage of the newest reply (read-only, same bounded tail read) ----

const USAGE_TAIL_BYTES = 1024 * 1024
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0)

/** Window assumption: 200k, or 1M once the context has outgrown 200k (the model id in the file does not say). */
export const windowFor = (contextTokens: number): number => (contextTokens > 200_000 ? 1_000_000 : 200_000)

/** Newest assistant line that carries `usage`. Pure; reads only numbers and the model id, never message text. */
export function parseLatestUsage(lines: string[]): Omit<SessionUsage, 'sessionId' | 'updatedAt'> | null {
  for (let i = lines.length - 1; i >= 0; i--) {
    let o: unknown
    try {
      o = JSON.parse(lines[i])
    } catch {
      continue
    }
    const rec = o as { type?: unknown; isSidechain?: unknown; message?: { model?: unknown; usage?: Record<string, unknown> } }
    if (rec?.type !== 'assistant' || rec.isSidechain === true) continue
    const u = rec.message?.usage
    const model = typeof rec.message?.model === 'string' ? rec.message.model : ''
    if (!u || typeof u !== 'object' || model.startsWith('<')) continue // synthetic (error/interrupt) messages carry no real usage
    const inputTokens = num(u.input_tokens)
    const cacheReadTokens = num(u.cache_read_input_tokens)
    const cacheCreationTokens = num(u.cache_creation_input_tokens)
    const outputTokens = num(u.output_tokens)
    const contextTokens = inputTokens + cacheReadTokens + cacheCreationTokens + outputTokens
    if (contextTokens === 0) continue
    return { model, contextTokens, inputTokens, cacheReadTokens, cacheCreationTokens, outputTokens, windowTokens: windowFor(contextTokens) }
  }
  return null
}

/** Usage of the newest session of this worktree, or null. Never throws; never writes; never logs text. */
export async function latestUsage(worktreePath: string, baseDir: string): Promise<SessionUsage | null> {
  try {
    const files = await collectSessionFiles(worktreePath, baseDir)
    files.sort((a, b) => b.mtimeMs - a.mtimeMs)
    for (const f of files.slice(0, 3)) {
      if (f.size === 0) continue
      const u = parseLatestUsage(await readTailLines(f.file, f.size, USAGE_TAIL_BYTES))
      if (u) return { sessionId: f.id, updatedAt: f.mtimeMs, ...u }
    }
  } catch {
    /* unreadable: treated as "no stats" */
  }
  return null
}
