/**
 * Scope import, pure part. A group keeps its own word-for-word copy of the scope it needs, so a Claude session never has to
 * reach into the original scope folder. This module finds the pointers inside the files you added (markdown links with an
 * anchor, and `path.md › Heading` citations), cuts the referenced sections out verbatim, and builds the provenance header
 * and the index. No fs, no Electron: main does the reading/writing (groups/scope.ts).
 */

export const WHOLE_FILE_MAX_CHARS = 6000
export const MAX_SLICES = 200
export const MAX_TOTAL_CHARS = 1_000_000
export const MAX_SOURCE_BYTES = 1_000_000

export const approxTokens = (chars: number) => Math.ceil(chars / 4)

/** GitHub-style anchor for a heading ("Registration / Login" -> "registration--login"). */
export const slugify = (heading: string): string => heading.trim().toLowerCase().replace(/[^\w\s-]/g, '').replace(/\s/g, '-')

export interface Heading {
  slug: string
  level: number
  title: string
  line: number // 1-based
}

/** ATX headings outside fenced code blocks. */
export function findHeadings(text: string): Heading[] {
  const out: Heading[] = []
  let fence: string | null = null
  const lines = text.split('\n')
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]
    const f = /^\s{0,3}(```+|~~~+)/.exec(l)
    if (f) {
      if (!fence) fence = f[1][0]
      else if (f[1][0] === fence) fence = null
      continue
    }
    if (fence) continue
    const m = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(l)
    if (m && m[2]) out.push({ slug: slugify(m[2]), level: m[1].length, title: m[2], line: i + 1 })
  }
  return out
}

export interface Section {
  title: string
  startLine: number // 1-based, inclusive (the heading line)
  endLine: number // inclusive
  /** Verbatim text of those lines, trailing blank lines trimmed. */
  text: string
}

/** The section under `heading`: from its line to just before the next heading of the same or a higher level. */
export function sectionOf(text: string, headings: Heading[], heading: Heading): Section {
  const lines = text.split('\n')
  const next = headings.find((h) => h.line > heading.line && h.level <= heading.level)
  let end = next ? next.line - 1 : lines.length
  while (end > heading.line && lines[end - 1].trim() === '') end--
  return { title: heading.title, startLine: heading.line, endLine: end, text: lines.slice(heading.line - 1, end).join('\n') }
}

export interface Pointer {
  /** Posix path relative to the reference root. */
  file: string
  /** Anchor slug from a markdown link. */
  anchor?: string
  /** Heading text candidates from a `path › Heading` citation (tried in order). */
  headings?: string[]
  /** What the entry file said, for the "not copied" list. */
  raw: string
}

const dirOf = (p: string) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '')

/** Posix normalise `a/b/../c`; null if it climbs above the root. */
export function normalizeRel(p: string): string | null {
  const out: string[] = []
  for (const seg of p.split('/')) {
    if (seg === '' || seg === '.') continue
    if (seg === '..') {
      if (!out.length) return null
      out.pop()
    } else out.push(seg)
  }
  return out.length ? out.join('/') : null
}

/**
 * Pointers found in one entry file. `entryRel` is the entry's own path relative to the reference root; links resolve
 * against its folder, citations against the root. A citation only counts when the file really exists (`exists`).
 */
export function parsePointers(text: string, entryRel: string, exists: (rel: string) => boolean): Pointer[] {
  const found: Pointer[] = []
  const seen = new Set<string>()
  const add = (p: Pointer) => {
    if (p.file === entryRel) return
    const key = `${p.file}#${p.anchor ?? ''}#${(p.headings ?? []).join('|')}`
    if (seen.has(key)) return
    seen.add(key)
    found.push(p)
  }

  // 1) markdown links to .md files (optionally with #anchor)
  for (const m of text.matchAll(/\[[^\]]*\]\(([^)\s#]+\.md)(#[^)\s]*)?\)/g)) {
    if (/^[a-z]+:/i.test(m[1])) continue // http:, mailto:, ...
    const rel = normalizeRel(`${dirOf(entryRel)}/${m[1]}`)
    if (!rel) continue
    add({ file: rel, anchor: m[2] ? decodeURIComponent(m[2].slice(1)).toLowerCase() : undefined, raw: m[0] })
  }

  // 2) "path/to/file.md › Heading" citations (several may share a line, separated by ; )
  for (const m of text.matchAll(/(?<!\]\()(?<![\w./-])((?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_.-]+\.md)(?:[ \t]*›[ \t]*([^;(\n]+))?/g)) {
    const rel = normalizeRel(m[1])
    if (!rel || !exists(rel)) continue
    const headingText = m[2]?.trim().replace(/[`*_.,:]+$/g, '').replace(/^[`*_]+/, '').trim()
    if (!headingText) {
      add({ file: rel, raw: m[0].trim() })
      continue
    }
    const parts = headingText.split(',').map((s) => s.trim()).filter(Boolean)
    const candidates = [...new Set([headingText, ...parts])]
    add({ file: rel, headings: candidates, raw: m[0].trim() })
  }
  return found
}

export type Resolved =
  | { ok: true; section: Section; whole: boolean }
  | { ok: false; reason: string; severity: 'missed' | 'skipped' }

/** Cut what a pointer refers to out of its target file's text. Headings win; a bare file is copied whole only when small. */
export function resolvePointer(text: string, p: Pointer): Resolved {
  const headings = findHeadings(text)
  if (p.anchor !== undefined && p.anchor !== '') {
    const h = headings.find((x) => x.slug === p.anchor)
    return h ? { ok: true, section: sectionOf(text, headings, h), whole: false } : { ok: false, reason: `no section "#${p.anchor}" in ${p.file}`, severity: 'missed' }
  }
  if (p.headings?.length) {
    // The whole citation first, then each comma-separated part: every part that resolves is copied by the caller (see resolveAll).
    const h = headings.find((x) => slugify(p.headings![0]) === x.slug)
    if (h) return { ok: true, section: sectionOf(text, headings, h), whole: false }
    return { ok: false, reason: `no section "${p.headings[0]}" in ${p.file}`, severity: 'missed' }
  }
  const lines = text.split('\n')
  if (text.length > WHOLE_FILE_MAX_CHARS) return { ok: false, reason: `whole file is ${Math.round(text.length / 1024)} KB: point at a section, or add the file as an entry`, severity: 'skipped' }
  return { ok: true, section: { title: p.file.split('/').pop() ?? p.file, startLine: 1, endLine: lines.length, text: text.replace(/\s+$/, '') }, whole: true }
}

/**
 * Like resolvePointer, but a citation with several comma-separated headings ("Registration / Login, Patients Management")
 * yields every part that resolves when the whole string is not itself a heading.
 */
export function resolveAll(text: string, p: Pointer): Resolved[] {
  if (p.headings && p.headings.length > 1) {
    const headings = findHeadings(text)
    const whole = headings.find((x) => x.slug === slugify(p.headings![0]))
    if (!whole) {
      const parts = p.headings.slice(1)
      const out: Resolved[] = []
      for (const part of parts) {
        const h = headings.find((x) => x.slug === slugify(part))
        out.push(h ? { ok: true, section: sectionOf(text, headings, h), whole: false } : { ok: false, reason: `no section "${part}" in ${p.file}`, severity: 'missed' })
      }
      return out
    }
  }
  return [resolvePointer(text, p)]
}

export interface CopyHeader {
  source: string
  section?: string
  lines?: [number, number]
  copied: string // ISO time
}

/** HTML comment (invisible when rendered) saying exactly where a copy came from. */
export function copyHeader(h: CopyHeader): string {
  return [
    '<!-- fanout scope copy: word for word, do not edit (re-importing replaces it)',
    `source: ${h.source}`,
    ...(h.section ? [`section: ${h.section}`] : []),
    ...(h.lines ? [`lines: ${h.lines[0]}-${h.lines[1]}`] : []),
    `copied: ${h.copied}`,
    '-->',
    ''
  ].join('\n')
}

/** Strip our header again (used to compare a copy with its source). */
export const stripHeader = (copy: string): string => copy.replace(/^<!-- (?:fanout|wt-claude) scope copy[\s\S]*?-->\n/, '')

export function sliceFileName(n: number, file: string, title: string): string {
  const base = (file.split('/').pop() ?? file).replace(/\.md$/i, '')
  const s = slugify(title).replace(/-+/g, '-').slice(0, 40).replace(/^-|-$/g, '') || 'section'
  return `${String(n).padStart(2, '0')}-${base}--${s}.md`
}

export function entryFileName(rel: string): string {
  const parts = rel.replace(/\.md$/i, '').split('/')
  return `${parts.slice(-2).join('--')}.md`
}

export interface IndexItem {
  file: string // path inside scope/
  source: string
  section?: string
  lines?: [number, number]
  tokens: number
  referencedBy: string[]
}
export interface Unresolved {
  from: string
  raw: string
  reason: string
  severity: 'missed' | 'skipped'
}

export function buildIndex(args: { groupName: string; referenceName: string; importedAt: string; entries: IndexItem[]; slices: IndexItem[]; unresolved: Unresolved[]; truncated: boolean }): string {
  const tot = [...args.entries, ...args.slices].reduce((a, i) => a + i.tokens, 0)
  const cell = (s: string) => s.replace(/\|/g, '\\|').replace(/\n/g, ' ')
  const out: string[] = []
  out.push(`# Scope index: ${args.groupName}`, '')
  out.push(`Copied word for word from \`${args.referenceName}\` on ${args.importedAt}. Read this index first and open only the slices you need (about ${tot.toLocaleString('en-US')} tokens if you read everything). Never edit \`scope/\`; it is regenerated on import. Put your own notes in the group folder, not here.`, '')
  out.push('## Entry files (whole files you added)', '')
  if (args.entries.length) {
    out.push('| File | Original | ~Tokens |', '|---|---|---|')
    for (const e of args.entries) out.push(`| [${cell(e.file)}](${e.file}) | ${cell(e.source)} | ${e.tokens} |`)
  } else out.push('_None._')
  out.push('', '## Slices (sections the entry files point to)', '')
  if (args.slices.length) {
    out.push('| File | Original | Section | Lines | ~Tokens | Pointed to by |', '|---|---|---|---|---|---|')
    for (const s of args.slices) out.push(`| [${cell(s.file)}](${s.file}) | ${cell(s.source)} | ${cell(s.section ?? '')} | ${s.lines ? `${s.lines[0]}-${s.lines[1]}` : 'all'} | ${s.tokens} | ${cell(s.referencedBy.join(', '))} |`)
  } else out.push('_None._')
  const missed = args.unresolved.filter((u) => u.severity === 'missed')
  const skipped = args.unresolved.filter((u) => u.severity === 'skipped')
  if (missed.length) {
    out.push('', '## Not copied: needs attention', '', 'These pointers could not be followed. Ask the owner of the scope, or add the file by hand.', '')
    for (const u of missed) out.push(`- \`${cell(u.raw)}\` in ${u.from}: ${u.reason}`)
  }
  if (skipped.length) {
    out.push('', '## Not copied: whole files that are too large', '')
    for (const u of skipped) out.push(`- \`${cell(u.raw)}\` in ${u.from}: ${u.reason}`)
  }
  if (args.truncated) out.push('', '## Import stopped at its size limit', '', 'Some pointers were not followed. Add fewer entry files or point at smaller sections.')
  out.push('')
  return out.join('\n')
}
