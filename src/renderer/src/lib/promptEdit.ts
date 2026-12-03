/**
 * Text selection inside Claude Code's prompt line, pure (no xterm, no DOM). Claude draws its prompt between two `────` rules
 * as `❯ <text>` and keeps the real terminal cursor on the insertion point, so the app can read the text and the cursor from the
 * buffer. The selection is only an overlay: nothing is sent until the user cuts, deletes or types over it, and then it is done
 * with Claude's own keys (arrow moves + Backspace), so Claude stays the owner of its input. One buffer row at a time.
 */

/** One character of the prompt row: its text, first column and width in cells (wide characters take 2). */
export interface PChar {
  text: string
  col: number
  width: number
}

export const GUTTER_COLS = 2
export const MAX_EDIT_CHARS = 2000

export const isRuleRow = (row: string): boolean => /^\s*[─━]{20,}\s*$/.test(row)

/** `❯ 1. Yes` style menu rows share the marker with the prompt but are not text input. */
export const looksLikePromptRow = (row: string): boolean => /^[❯>!] /.test(row) && !/^[❯>] \d+[.)]/.test(row)

/** The cursor row is the prompt when a rule lies above and another below it (within a few rows). */
export function isInsideRules(rows: readonly string[], y: number, reach = 12): boolean {
  const find = (dir: 1 | -1) => {
    for (let i = 1; i <= reach; i++) {
      const r = rows[y + dir * i]
      if (r === undefined) return false
      if (isRuleRow(r)) return true
    }
    return false
  }
  return find(-1) && find(1)
}

/** Characters of the prompt row after the 2-column gutter, with trailing blanks removed. */
export function promptChars(cells: readonly PChar[]): PChar[] {
  const out = cells.filter((c) => c.col >= GUTTER_COLS)
  while (out.length && out[out.length - 1].text.trim() === '') out.pop()
  return out
}

/** Index of the character the cursor is in front of (cursorX is the column the next typed character lands in). */
export const cursorIndex = (chars: readonly PChar[], cursorX: number): number => chars.filter((c) => c.col < cursorX).length

const isWord = (t: string) => /[\p{L}\p{N}_]/u.test(t)

/** macOS ⌥← : skip blanks/punctuation backwards, then the word. */
export function wordLeft(chars: readonly PChar[], i: number): number {
  let k = i
  while (k > 0 && !isWord(chars[k - 1].text)) k--
  while (k > 0 && isWord(chars[k - 1].text)) k--
  return k
}

/** macOS ⌥→ : skip blanks/punctuation forwards, then the word. */
export function wordRight(chars: readonly PChar[], i: number): number {
  let k = i
  while (k < chars.length && !isWord(chars[k].text)) k++
  while (k < chars.length && isWord(chars[k].text)) k++
  return k
}

export type SelectKey = 'word-left' | 'word-right' | 'line-start' | 'line-end' | 'all'
export interface Sel {
  anchor: number
  head: number
}

/** Extend (or start) a selection. The anchor is where the selection began; the head is the moving end. */
export function extendSelection(sel: Sel | null, key: SelectKey, chars: readonly PChar[], cursor: number): Sel {
  if (key === 'all') return { anchor: 0, head: chars.length }
  const anchor = sel ? sel.anchor : cursor
  const from = sel ? sel.head : cursor
  const head = key === 'word-left' ? wordLeft(chars, from) : key === 'word-right' ? wordRight(chars, from) : key === 'line-start' ? 0 : chars.length
  return { anchor, head }
}

export const isEmptySel = (s: Sel): boolean => s.anchor === s.head

/** The xterm cell range to highlight: first column and total width in cells. */
export function selectionCells(chars: readonly PChar[], s: Sel): { col: number; length: number } | null {
  const a = Math.min(s.anchor, s.head)
  const b = Math.max(s.anchor, s.head)
  if (a === b || b > chars.length) return null
  const start = chars[a].col
  const last = chars[b - 1]
  return { col: start, length: last.col + last.width - start }
}

export const selectedText = (chars: readonly PChar[], s: Sel): string =>
  chars.slice(Math.min(s.anchor, s.head), Math.max(s.anchor, s.head)).map((c) => c.text).join('')

/**
 * The keystrokes that remove the selection with Claude's own editing: step the cursor to the end of the selection, then
 * Backspace once per character. Returns null when it would be unreasonably long (the caller then does nothing).
 */
export function deleteSequence(cursor: number, s: Sel): string | null {
  const start = Math.min(s.anchor, s.head)
  const end = Math.max(s.anchor, s.head)
  const n = end - start
  const move = end - cursor
  if (n === 0 || n > MAX_EDIT_CHARS || Math.abs(move) > MAX_EDIT_CHARS) return null
  return (move >= 0 ? '\x1b[C'.repeat(move) : '\x1b[D'.repeat(-move)) + '\x7f'.repeat(n)
}
