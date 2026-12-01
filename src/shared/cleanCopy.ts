/**
 * "Copy clean": turns text selected from a Claude Code terminal into something pasteable (PR title/body, issue text).
 * Claude hard-wraps at the terminal width, indents its answer and sometimes draws box borders, so a raw selection pastes
 * with broken lines. Pure and conservative: code fences, lists, headings, tables and short lines are left alone.
 */

const BOX = '\\u2500-\\u257f'
const BORDER_ONLY = new RegExp(`^[\\s${BOX}]*[${BOX}][\\s${BOX}]*$`)
const SIDE_LEFT = /^\s*[│┃║]\s?/
const SIDE_RIGHT = /\s*[│┃║]\s*$/
const BULLET = /^\s*[●⏺]\s+/
const LIST_ITEM = /^\s*(?:[-*+•]|\d+[.)])\s+/
const BLOCK_START = /^\s*(?:#{1,6}\s|>|\||```|~~~|---+\s*$|===+\s*$)/
const indentOf = (l: string) => l.length - l.trimStart().length

export function cleanCopy(input: string): string {
  let lines = input.replace(/\r\n?/g, '\n').split('\n').map((l) => l.replace(/\s+$/, ''))

  // 1. Box drawing: drop pure border lines, strip side bars.
  lines = lines.filter((l) => !BORDER_ONLY.test(l)).map((l) => (SIDE_LEFT.test(l) || SIDE_RIGHT.test(l) ? l.replace(SIDE_LEFT, '').replace(SIDE_RIGHT, '') : l))

  // 2. Claude's response marker on the first line.
  const first = lines.findIndex((l) => l.trim() !== '')
  // Replaced by spaces (not deleted) so its continuation lines, aligned under the text, dedent together with it.
  if (first >= 0) lines[first] = lines[first].replace(BULLET, (m) => ' '.repeat(m.length))

  // 3. Trim blank edges, then remove the common indent.
  while (lines.length && lines[0].trim() === '') lines.shift()
  while (lines.length && lines[lines.length - 1].trim() === '') lines.pop()
  const indents = lines.filter((l) => l.trim() !== '').map(indentOf)
  const base = indents.length ? Math.min(...indents) : 0
  if (base > 0) lines = lines.map((l) => l.slice(Math.min(base, indentOf(l))))

  if (lines.length) lines[0] = lines[0].trimStart()

  // 4. Unwrap hard-wrapped paragraphs: only join when the previous line is nearly as wide as the widest line
  //    (i.e. it was cut by the terminal width, not by the author).
  const maxLen = Math.max(0, ...lines.map((l) => l.length))
  const out: string[] = []
  let fence = false
  for (const line of lines) {
    if (/^\s*(```|~~~)/.test(line)) {
      fence = !fence
      out.push(line)
      continue
    }
    const prev = out[out.length - 1]
    const joinable =
      !fence &&
      prev !== undefined &&
      prev.trim() !== '' &&
      line.trim() !== '' &&
      maxLen >= 40 &&
      prev.length >= maxLen * 0.75 &&
      !BLOCK_START.test(line) &&
      !LIST_ITEM.test(line) &&
      !BLOCK_START.test(prev) &&
      (indentOf(line) === indentOf(prev) || (LIST_ITEM.test(prev) && indentOf(line) > indentOf(prev)))
    if (joinable) out[out.length - 1] = `${prev} ${line.trim()}`
    else out.push(line)
  }
  return out.join('\n')
}
