/**
 * Scope import (filesystem side). Reads ONLY inside the chosen reference folder (realpath containment, regular .md files,
 * size-capped) and writes ONLY inside the group's own folder. Never writes to the reference, never runs anything.
 * Pure Node (no Electron).
 */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { resolveInsideWorktree } from '../links/links'
import {
  MAX_SLICES,
  MAX_SOURCE_BYTES,
  MAX_TOTAL_CHARS,
  approxTokens,
  buildIndex,
  copyHeader,
  entryFileName,
  findHeadings,
  normalizeRel,
  parsePointers,
  resolveAll,
  sectionOf,
  sliceFileName,
  slugify,
  type IndexItem,
  type Unresolved
} from '../../shared/scopeImport'

const sha = (s: string) => createHash('sha256').update(s).digest('hex')

export interface ManifestItem {
  file: string // path inside scope/
  kind: 'entry' | 'slice'
  source: string // relative to the reference folder
  section?: string
  slug?: string
  lines?: [number, number]
  sha256: string // of the copied text without our header
  tokens: number
  referencedBy: string[]
}
export interface Manifest {
  version: 1
  importedAt: string
  referenceName: string
  entries: string[]
  items: ManifestItem[]
  unresolved: Unresolved[]
  truncated: boolean
}

export interface ImportResult {
  importedAt: string
  entries: number
  slices: number
  tokens: number
  unresolved: Unresolved[]
  truncated: boolean
}

/** Read a .md file by path relative to the reference root, or null when it is outside, missing, not a file, too big or not text. */
function readRef(realRoot: string, rel: string): string | null {
  const n = normalizeRel(rel)
  if (!n || !/\.md$/i.test(n)) return null
  const real = resolveInsideWorktree(realRoot, n)
  if (!real) return null
  try {
    if (statSync(real).size > MAX_SOURCE_BYTES) return null
    const text = readFileSync(real, 'utf8')
    return text.includes('\0') ? null : text
  } catch {
    return null
  }
}

export function importScope(opts: { referenceDir: string; entries: string[]; groupDir: string; groupName: string; now?: Date }): ImportResult {
  const realRoot = realpathSync(opts.referenceDir)
  if (!existsSync(opts.groupDir)) throw new Error('The group folder is missing')
  const importedAt = (opts.now ?? new Date()).toISOString()
  const cache = new Map<string, string | null>()
  const get = (rel: string) => {
    if (!cache.has(rel)) cache.set(rel, readRef(realRoot, rel))
    return cache.get(rel) ?? null
  }
  const exists = (rel: string) => get(rel) !== null

  const entryRels = [...new Set(opts.entries.map((e) => normalizeRel(e)).filter((e): e is string => !!e))]
  const entrySet = new Set(entryRels)
  const unresolved: Unresolved[] = []
  const seenUnresolved = new Set<string>()
  const noteUnresolved = (u: Unresolved) => {
    const k = `${u.from}|${u.raw}|${u.reason}`
    if (seenUnresolved.has(k)) return
    seenUnresolved.add(k)
    unresolved.push(u)
  }

  const files = new Map<string, string>() // path inside scope/ -> content
  const items: ManifestItem[] = []
  const sliceByKey = new Map<string, ManifestItem>()
  let totalChars = 0
  let truncated = false

  for (const rel of entryRels) {
    const text = get(rel)
    if (text === null) {
      noteUnresolved({ from: rel, raw: rel, reason: 'cannot be read (missing, not a .md file, outside the reference folder or too large)', severity: 'missed' })
      continue
    }
    const file = `entries/${entryFileName(rel)}`
    files.set(file, copyHeader({ source: rel, copied: importedAt }) + text)
    totalChars += text.length
    items.push({ file, kind: 'entry', source: rel, sha256: sha(text), tokens: approxTokens(text.length), referencedBy: [] })
  }

  let n = 0
  for (const rel of entryRels) {
    const text = get(rel)
    if (text === null) continue
    for (const p of parsePointers(text, rel, exists)) {
      if (entrySet.has(p.file)) continue // already copied whole as an entry
      const target = get(p.file)
      if (target === null) {
        noteUnresolved({ from: rel, raw: p.raw, reason: `${p.file} cannot be read (missing, outside the reference folder or too large)`, severity: 'missed' })
        continue
      }
      for (const r of resolveAll(target, p)) {
        if (!r.ok) {
          noteUnresolved({ from: rel, raw: p.raw, reason: r.reason, severity: r.severity })
          continue
        }
        const key = `${p.file}:${r.section.startLine}-${r.section.endLine}`
        const have = sliceByKey.get(key)
        if (have) {
          if (!have.referencedBy.includes(rel)) have.referencedBy.push(rel)
          continue
        }
        if (n >= MAX_SLICES || totalChars + r.section.text.length > MAX_TOTAL_CHARS) {
          truncated = true
          continue
        }
        n++
        const file = `slices/${sliceFileName(n, p.file, r.section.title)}`
        const lines: [number, number] | undefined = r.whole ? undefined : [r.section.startLine, r.section.endLine]
        files.set(file, copyHeader({ source: p.file, section: r.whole ? undefined : r.section.title, lines, copied: importedAt }) + r.section.text + '\n')
        totalChars += r.section.text.length
        const item: ManifestItem = { file, kind: 'slice', source: p.file, section: r.whole ? undefined : r.section.title, slug: r.whole ? undefined : slugify(r.section.title), lines, sha256: sha(r.section.text), tokens: approxTokens(r.section.text.length), referencedBy: [rel] }
        sliceByKey.set(key, item)
        items.push(item)
      }
    }
  }

  const toIndex = (i: ManifestItem): IndexItem => ({ file: i.file, source: i.source, section: i.section, lines: i.lines, tokens: i.tokens, referencedBy: i.referencedBy })
  const referenceName = basename(opts.referenceDir)
  const index = buildIndex({
    groupName: opts.groupName,
    referenceName,
    importedAt: importedAt.slice(0, 10),
    entries: items.filter((i) => i.kind === 'entry').map(toIndex),
    slices: items.filter((i) => i.kind === 'slice').map(toIndex),
    unresolved,
    truncated
  })
  const manifest: Manifest = { version: 1, importedAt, referenceName, entries: entryRels, items, unresolved, truncated }

  // Build aside, then swap: a failed import never leaves a half-written scope/.
  const finalDir = join(opts.groupDir, 'scope')
  const tmp = join(opts.groupDir, `scope.tmp-${process.pid}`)
  rmSync(tmp, { recursive: true, force: true })
  mkdirSync(join(tmp, 'entries'), { recursive: true })
  mkdirSync(join(tmp, 'slices'), { recursive: true })
  for (const [f, c] of files) writeFileSync(join(tmp, f), c)
  writeFileSync(join(tmp, 'SCOPE-INDEX.md'), index)
  writeFileSync(join(tmp, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
  rmSync(finalDir, { recursive: true, force: true })
  renameSync(tmp, finalDir)

  return { importedAt, entries: items.filter((i) => i.kind === 'entry').length, slices: items.filter((i) => i.kind === 'slice').length, tokens: items.reduce((a, i) => a + i.tokens, 0), unresolved, truncated }
}

export interface ScopeItemStatus {
  file: string
  kind: 'entry' | 'slice'
  source: string
  section?: string
  lines?: [number, number]
  tokens: number
  state: 'same' | 'changed' | 'missing'
}
export interface ScopeStatus {
  importedAt: string
  referenceName: string
  entries: string[]
  items: ScopeItemStatus[]
  unresolved: Unresolved[]
  truncated: boolean
}

/** What was imported, and whether each original has changed since (compared by hash; nothing is modified). */
export function scopeStatus(opts: { referenceDir: string | undefined; groupDir: string }): ScopeStatus | null {
  const mf = join(opts.groupDir, 'scope', 'manifest.json')
  if (!existsSync(mf)) return null
  let m: Manifest
  try {
    m = JSON.parse(readFileSync(mf, 'utf8')) as Manifest
    if (m.version !== 1 || !Array.isArray(m.items)) return null
  } catch {
    return null
  }
  let realRoot: string | null = null
  try {
    if (opts.referenceDir) realRoot = realpathSync(opts.referenceDir)
  } catch {
    realRoot = null
  }
  const items: ScopeItemStatus[] = m.items.map((i) => {
    const base = { file: i.file, kind: i.kind, source: i.source, section: i.section, lines: i.lines, tokens: i.tokens }
    const text = realRoot ? readRef(realRoot, i.source) : null
    if (text === null) return { ...base, state: 'missing' as const }
    // Entries are stored as-is; a whole-file slice is stored with trailing whitespace trimmed (see resolvePointer).
    if (i.kind === 'entry' || !i.slug) return { ...base, state: sha(i.kind === 'entry' ? text : text.replace(/\s+$/, '')) === i.sha256 ? ('same' as const) : ('changed' as const) }
    const hs = findHeadings(text)
    const h = hs.find((x) => x.slug === i.slug)
    if (!h) return { ...base, state: 'changed' as const }
    return { ...base, state: sha(sectionOf(text, hs, h).text) === i.sha256 ? ('same' as const) : ('changed' as const) }
  })
  return { importedAt: m.importedAt, referenceName: m.referenceName, entries: m.entries, items, unresolved: m.unresolved, truncated: m.truncated }
}

/** Names of the files currently in a group's scope/ (used by tests and cleanup checks). */
export const scopeFiles = (groupDir: string): string[] => {
  const out: string[] = []
  const walk = (d: string, pre: string) => {
    for (const e of readdirSync(d, { withFileTypes: true })) (e.isDirectory() ? walk(join(d, e.name), `${pre}${e.name}/`) : out.push(`${pre}${e.name}`))
  }
  if (existsSync(join(groupDir, 'scope'))) walk(join(groupDir, 'scope'), '')
  return out.sort()
}
