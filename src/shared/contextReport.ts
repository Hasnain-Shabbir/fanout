/**
 * Parser for the text `claude -p "/context"` prints (the same breakdown as /context inside Claude Code). Pure. The format is
 * Claude Code's, not ours, so everything is defensive: anything unexpected is skipped, sizes are capped, and a report that
 * cannot be recognised at all is `null`. Report text is never logged.
 */
export interface ContextCategory {
  name: string
  tokens: number
  /** Share of the window, as printed (0-100). */
  pct: number
}

export interface ContextRow {
  name: string
  detail: string
  tokens: number
}

export interface ContextSection {
  title: string
  rows: ContextRow[]
}

export interface ContextReport {
  model: string
  used: number
  window: number
  pct: number
  categories: ContextCategory[]
  sections: ContextSection[]
}

const MAX_SECTIONS = 8
const MAX_ROWS = 300
const MAX_TEXT = 300

/** "13.1k" -> 13100, "1m" -> 1000000, "~170" -> 170, "< 20" -> 20, "604" -> 604. */
export function parseTokens(s: string): number | null {
  const m = /^[~<\s]*([\d,]+(?:\.\d+)?)\s*([kKmM]?)\s*$/.exec(s.trim())
  if (!m) return null
  const n = Number(m[1].replace(/,/g, ''))
  if (!Number.isFinite(n)) return null
  const mult = m[2].toLowerCase() === 'k' ? 1000 : m[2].toLowerCase() === 'm' ? 1_000_000 : 1
  return Math.round(n * mult)
}

const cells = (line: string): string[] => line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim())
const isTableLine = (l: string) => l.trim().startsWith('|')
const isRule = (l: string) => /^\|?[\s:|-]+\|?$/.test(l.trim()) && l.includes('-')
const clip = (s: string) => (s.length > MAX_TEXT ? s.slice(0, MAX_TEXT) : s)

function readTable(lines: string[], from: number): { header: string[]; rows: string[][]; next: number } | null {
  let i = from
  while (i < lines.length && !isTableLine(lines[i]) && !lines[i].startsWith('#')) i++
  if (i >= lines.length || !isTableLine(lines[i])) return null
  const header = cells(lines[i++])
  if (i < lines.length && isRule(lines[i])) i++
  const rows: string[][] = []
  while (i < lines.length && isTableLine(lines[i]) && rows.length < MAX_ROWS) rows.push(cells(lines[i++]))
  return { header, rows, next: i }
}

export function parseContextReport(text: string): ContextReport | null {
  const start = text.indexOf('## Context Usage')
  if (start < 0) return null
  const lines = text.slice(start).split('\n')

  const model = /\*\*Model:\*\*\s*(.+?)\s*$/m.exec(text.slice(start))?.[1] ?? ''
  const tk = /\*\*Tokens:\*\*\s*([^\s/]+)\s*\/\s*([^\s(]+)\s*\((\d+(?:\.\d+)?)%\)/.exec(text.slice(start))
  const used = tk ? parseTokens(tk[1]) : null
  const window = tk ? parseTokens(tk[2]) : null
  if (!tk || used === null || window === null || window <= 0) return null

  const categories: ContextCategory[] = []
  const sections: ContextSection[] = []
  for (let i = 0; i < lines.length; i++) {
    const h = /^###\s+(.+?)\s*$/.exec(lines[i])
    if (!h) continue
    const table = readTable(lines, i + 1)
    if (!table) continue
    if (/usage by category/i.test(h[1])) {
      for (const r of table.rows) {
        const tokens = parseTokens(r[1] ?? '')
        const pct = Number.parseFloat((r[2] ?? '').replace('%', ''))
        if (r[0] && tokens !== null) categories.push({ name: clip(r[0]), tokens, pct: Number.isFinite(pct) ? pct : (tokens / window) * 100 })
      }
    } else if (sections.length < MAX_SECTIONS) {
      const rows: ContextRow[] = []
      // Memory files print "Type | Path | Tokens": the file name is the useful label, the path and type are the detail.
      const byPath = /^type$/i.test(table.header[0] ?? '') && /^path$/i.test(table.header[1] ?? '')
      for (const r of table.rows) {
        const tokens = parseTokens(r[r.length - 1] ?? '')
        if (!r[0] || tokens === null) continue
        if (byPath && r[1]) rows.push({ name: clip(r[1].slice(r[1].lastIndexOf('/') + 1) || r[1]), detail: clip(`${r[1]} · ${r[0]}`), tokens })
        else rows.push({ name: clip(r[0]), detail: clip(r.slice(1, -1).join(' · ')), tokens })
      }
      if (rows.length) sections.push({ title: clip(h[1]), rows })
    }
    i = table.next - 1
  }
  if (categories.length === 0) return null
  return { model: clip(model), used, window, pct: Math.round((used / window) * 100), categories, sections }
}
