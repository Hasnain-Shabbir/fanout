/**
 * Pure rules for "markdown styling" of terminal text. Input: the plain text of buffer lines. Output: which character
 * ranges to colour and which lines to tint. It never changes text (every character stays), so it cannot disturb
 * Claude's own screen redraws; the caller applies the result as xterm decorations (colour only).
 *
 * Claude Code already renders markdown outside code blocks, so leftover markers (`## `, `**x**`, backticks) mean the
 * text is raw (typically a reply inside a code block, e.g. a PR description). Those are what get styled.
 */

export type SpanKind = 'marker' | 'heading' | 'code' | 'bullet' | 'bold' | 'hunk' | 'label' | 'answer'
export type FillKind = 'add' | 'del'

export interface Span {
  /** String indices into the line, [start, end). */
  start: number
  end: number
  kind: SpanKind
}

export interface LineStyle {
  spans: Span[]
  /** Tint the whole line (diff add / delete). */
  fill?: FillKind
  /** This line is a ``` fence; `open` = it starts a block (the copy button goes on opening fences). */
  fence?: { open: boolean; lang: string }
}

const DIFF_LANGS = new Set(['diff', 'patch'])
/** Fence languages whose content is prose/markdown (an empty language counts: Claude often writes a bare ```). */
const MD_LANGS = new Set(['', 'text', 'txt', 'md', 'markdown', 'plain'])

const FENCE = /^(\s*)```([A-Za-z0-9_+-]*)\s*$/
const HEADING = /^(\s{0,6})(#{2,4})(\s+)(\S.*)$/
const BULLET = /^(\s{0,12})([-*])(\s+)(?=\S)/
const NUMBERED = /^(\s{0,12})(\d{1,2}[.)])(\s+)(?=\S)/
/** Plan/question text: "Q3 - Title:" (optionally after ❓), "➡️ answer" / "Recommended:" lines, and --- style dividers. */
const QUESTION = /^(\s*)(?:❓\s*)?(Q\d+\b[^:\n]{0,60}:)/u
const ANSWER = /^(\s*)(➡️?|➜|→|⇒|Recommended:|Recommendation:)/u
const DIVIDER = /^\s*(?:-{3,}|─{3,}|━{3,}|═{3,}|\*{3,}|_{3,})\s*$/
const BOLD = /\*\*(?=\S)(.+?)(?<=\S)\*\*/g
const CODE = /`([^`\n]+)`/g

/** Number of lines at most that a single call analyses (the caller keeps windows small anyway). */
export const MAX_LINES = 2000

/**
 * Styles a window of consecutive lines. Fence state starts "outside a block" at the first line of the window.
 */
export function styleLines(lines: readonly string[]): LineStyle[] {
  const out: LineStyle[] = []
  // Nested blocks: a fence WITH a language always opens (a closing fence has none), so a ```diff inside a ```text
  // (a PR description in a code block) is its own block; a bare ``` closes the innermost one (or opens when none is open).
  const stack: string[] = []
  for (const text of lines.slice(0, MAX_LINES)) {
    const style: LineStyle = { spans: [] }
    const f = FENCE.exec(text)
    if (f) {
      const l = f[2].toLowerCase()
      if (stack.length === 0 || l !== '') {
        stack.push(l)
        style.fence = { open: true, lang: l }
      } else {
        style.fence = { open: false, lang: stack.pop()! }
      }
      style.spans.push({ start: f[1].length, end: text.length, kind: 'marker' })
      out.push(style)
      continue
    }
    const inFence = stack.length > 0
    const lang = inFence ? stack[stack.length - 1] : ''
    if (inFence && DIFF_LANGS.has(lang)) {
      const t = text.trimStart()
      if (/^\+(?!\+\+)/.test(t)) style.fill = 'add'
      else if (/^-(?!--)/.test(t)) style.fill = 'del'
      else if (t.startsWith('@@')) style.spans.push({ start: text.length - t.length, end: text.length, kind: 'hunk' })
      out.push(style)
      continue
    }
    if (!inFence || MD_LANGS.has(lang)) markdownSpans(text, style.spans)
    out.push(style)
  }
  return out
}

function markdownSpans(text: string, spans: Span[]): void {
  if (!text.trim()) return
  if (DIVIDER.test(text)) {
    spans.push({ start: text.length - text.trimStart().length, end: text.trimEnd().length, kind: 'marker' })
    return
  }
  const ans = ANSWER.exec(text)
  if (ans) {
    spans.push({ start: ans[1].length, end: text.trimEnd().length, kind: 'answer' })
    return
  }
  const h = HEADING.exec(text)
  if (h) {
    const s = h[1].length
    spans.push({ start: s, end: s + h[2].length, kind: 'marker' })
    spans.push({ start: s + h[2].length + h[3].length, end: text.length, kind: 'heading' })
    return // a heading line is styled as a whole; inline markers inside it stay plain
  }
  const taken: [number, number][] = []
  const free = (a: number, b: number) => taken.every(([x, y]) => b <= x || a >= y)
  const add = (a: number, b: number, kind: SpanKind) => {
    spans.push({ start: a, end: b, kind })
  }
  for (const m of text.matchAll(CODE)) {
    const a = m.index!
    const b = a + m[0].length
    taken.push([a, b])
    add(a, a + 1, 'marker')
    add(a + 1, b - 1, 'code')
    add(b - 1, b, 'marker')
  }
  for (const m of text.matchAll(BOLD)) {
    const a = m.index!
    const b = a + m[0].length
    if (!free(a, b)) continue
    taken.push([a, b])
    add(a, a + 2, 'marker')
    add(a + 2, b - 2, 'bold')
    add(b - 2, b, 'marker')
  }
  const q = QUESTION.exec(text)
  if (q) {
    const qs = text.indexOf(q[2], q[1].length) // after the optional ❓
    if (free(qs, qs + q[2].length)) add(qs, qs + q[2].length, 'label')
  }
  const bl = BULLET.exec(text)
  if (bl && free(bl[1].length, bl[1].length + 1)) add(bl[1].length, bl[1].length + 1, 'bullet')
  const nl = NUMBERED.exec(text)
  if (nl && free(nl[1].length, nl[1].length + nl[2].length)) add(nl[1].length, nl[1].length + nl[2].length, 'bullet')
  spans.sort((x, y) => x.start - y.start)
}

/**
 * `lines[0]` is an opening fence. Returns the lines inside that block (nested fences included, verbatim) up to its matching
 * close, or to the end if it is not closed yet.
 */
export function blockFrom(lines: readonly string[]): string[] {
  let depth = 0
  const inner: string[] = []
  for (let i = 0; i < Math.min(lines.length, MAX_LINES); i++) {
    const f = FENCE.exec(lines[i])
    if (f) {
      if (depth === 0 || f[2] !== '') depth++
      else depth--
      if (depth === 0) return inner
      if (i === 0) continue
    }
    if (i > 0) inner.push(lines[i])
  }
  return inner
}

/** Dedents and trims the lines of a fenced block for copying (common leading indent removed, trailing spaces dropped). */
export function blockText(lines: readonly string[]): string {
  const rows = lines.map((l) => l.replace(/\s+$/, ''))
  const indents = rows.filter((l) => l.trim()).map((l) => l.length - l.trimStart().length)
  const cut = indents.length ? Math.min(...indents) : 0
  return rows.map((l) => l.slice(cut)).join('\n').replace(/^\n+|\n+$/g, '')
}

export interface Palette {
  marker: string
  heading: string
  code: string
  /** Background of an inline `code` span (the chip). */
  codeBg: string
  bullet: string
  bold: string
  hunk: string
  label: string
  answer: string
  addFg: string
  addBg: string
  delFg: string
  delBg: string
}

export const DARK_PALETTE: Palette = {
  marker: '#707A8A',
  heading: '#A5B4FF',
  code: '#76E3EA',
  codeBg: '#2B303B',
  bullet: '#A5B4FF',
  bold: '#FFE3A3',
  hunk: '#E3B341',
  label: '#F2CC60',
  answer: '#7EE787',
  addFg: '#7EE787',
  addBg: '#12351F',
  delFg: '#FF7B72',
  delBg: '#3E1A1E'
}

export const LIGHT_PALETTE: Palette = {
  marker: '#8A93A3',
  heading: '#2F4BB8',
  code: '#0E7C86',
  codeBg: '#E6E9EF',
  bullet: '#2F4BB8',
  bold: '#7A4E00',
  hunk: '#9A6700',
  label: '#9A6700',
  answer: '#1E7B34',
  addFg: '#1E7B34',
  addBg: '#DCF5E3',
  delFg: '#C0392B',
  delBg: '#FBE0DE'
}

/** Lines above the screen that are only read, so a code fence opened off screen is still recognised. */
const CONTEXT = 200
/** Lines beyond each edge of the screen that stay coloured, so a small scroll shows no flash. */
const KEEP = 50

export interface StyleRange {
  readFrom: number
  from: number
  to: number
}

/**
 * Which buffer lines to read and which to colour (`from` inclusive, `to` exclusive). Every coloured span is a DOM
 * element in xterm, so this follows the screen instead of growing with the scrollback.
 */
export function styleRange(viewportY: number, rows: number, length: number): StyleRange {
  const from = Math.max(0, viewportY - KEEP)
  return { readFrom: Math.max(0, from - CONTEXT), from, to: Math.min(length, viewportY + rows + KEEP) }
}
