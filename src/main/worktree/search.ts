/**
 * Search and replace across a worktree's files (the list git gives). Pure Node. Reading and writing go through
 * `editFile.ts`, so the same containment, size and text rules apply as in the editor.
 */
import { lstatSync } from 'node:fs'
import { join } from 'node:path'
import { Script, createContext } from 'node:vm'
import { MAX_SEARCH_MATCHES, MAX_SHOWN_PER_FILE, buildPattern, matchLine, pathFilter, replaceContent, type ReplaceResult, type SearchFile, type SearchMatch, type SearchQuery, type SearchResult } from '../../shared/search'
import { CHANGED_ON_DISK, readWorktreeFile, writeWorktreeFile, type WorktreeFile } from './editFile'

const FILE_MS = 1000
const TOTAL_MS = 20_000
const CONTEXT_BEFORE = 30
const CONTEXT_AFTER = 120
export const TOO_SLOW = 'That pattern takes too long to run. Make it more specific.'

/** A regular expression can backtrack for hours; this is the one way to stop it from the same thread. */
const sandbox = createContext({ job: null as (() => unknown) | null })
const run = new Script('job()')

function bounded<T>(job: () => T): T {
  try {
    sandbox.job = job
    return run.runInContext(sandbox, { timeout: FILE_MS }) as T
  } catch (e) {
    if ((e as { code?: string }).code === 'ERR_SCRIPT_EXECUTION_TIMEOUT') throw new Error(TOO_SLOW)
    throw e
  }
}

/** Null for anything that is not a searchable text file: deleted, too large, binary, or a link (its target is listed itself). */
function read(root: string, rel: string): WorktreeFile | null {
  try {
    if (lstatSync(join(root, rel)).isSymbolicLink()) return null
    return readWorktreeFile(root, rel)
  } catch {
    return null
  }
}

function matchesIn(content: string, pattern: RegExp, replacement: string | undefined, regex: boolean): { count: number; matches: SearchMatch[] } {
  const matches: SearchMatch[] = []
  let count = 0
  content.split('\n').forEach((raw, i) => {
    const line = raw.endsWith('\r') ? raw.slice(0, -1) : raw
    for (const m of matchLine(line, pattern, replacement, regex)) {
      count++
      if (matches.length >= MAX_SHOWN_PER_FILE) continue
      const end = m.index + m.text.length
      matches.push({
        line: i + 1,
        before: line.slice(Math.max(0, m.index - CONTEXT_BEFORE), m.index).trimStart(),
        hit: m.text.slice(0, CONTEXT_AFTER),
        after: line.slice(end, end + CONTEXT_AFTER),
        ...(m.to === undefined ? {} : { to: m.to.slice(0, CONTEXT_AFTER) })
      })
    }
  })
  return { count, matches }
}

/** `stale` turns true when a newer search has started: this one stops. */
export async function searchFiles(root: string, paths: string[], query: SearchQuery, replacement?: string, stale: () => boolean = () => false): Promise<SearchResult> {
  const pattern = buildPattern(query)
  const wanted = pathFilter(query.include, query.exclude)
  const files: SearchFile[] = []
  const until = Date.now() + TOTAL_MS
  let total = 0
  let seen = 0
  for (const path of paths) {
    if (!wanted(path)) continue
    if (++seen % 25 === 0) {
      await new Promise((r) => setImmediate(r))
      if (stale()) break
    }
    if (total >= MAX_SEARCH_MATCHES || Date.now() > until) return { files, total, truncated: true }
    const file = read(root, path)
    if (!file) continue
    const found = bounded(() => matchesIn(file.content, pattern, replacement, query.regex))
    if (!found.count) continue
    total += found.count
    files.push({ path, mtimeMs: file.mtimeMs, ...found })
  }
  return { files, total, truncated: false }
}

/** Replaces in exactly these files, each only if it is still as old as it was when it was searched. */
export function replaceInFiles(root: string, query: SearchQuery, replacement: string, targets: { path: string; mtimeMs: number }[]): ReplaceResult {
  const pattern = buildPattern(query)
  const result: ReplaceResult = { files: 0, replaced: 0, failed: [] }
  for (const { path, mtimeMs } of targets) {
    try {
      const file = read(root, path)
      if (!file) throw new Error('It can no longer be read')
      if (file.mtimeMs !== mtimeMs) throw new Error(CHANGED_ON_DISK)
      // Writing it back would turn every byte that is not UTF-8 into something else.
      if (file.content.includes('\uFFFD')) throw new Error('It is not UTF-8 text')
      const next = bounded(() => replaceContent(file.content, pattern, replacement, query.regex))
      if (!next.count || next.content === file.content) continue
      writeWorktreeFile(root, path, next.content, mtimeMs)
      result.files++
      result.replaced += next.count
    } catch (e) {
      const message = (e as Error).message
      result.failed.push({ path, error: message === CHANGED_ON_DISK ? 'It changed since the search' : message })
    }
  }
  return result
}
