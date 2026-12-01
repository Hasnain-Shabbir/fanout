/**
 * Pure parsing of file references in terminal output: `path`, `path:line`, `path:line:col`.
 * No fs here: whether a candidate is a real file inside the worktree is decided in main
 * (src/main/links/links.ts). Candidates are only hints; nothing is opened from this module.
 */

export interface FileLinkMatch {
  /** 0-based index into the line, end exclusive. */
  start: number
  end: number
  /** The text as written, including :line:col. */
  text: string
  path: string
  line?: number
  col?: number
}

// A path segment char. Deliberately excludes whitespace, quotes, brackets and ':' so the match stops at them.
const SEG = '[A-Za-z0-9_@.+~%-]'
// optional prefix (/, ./, ../ or repeated ../), directory segments, then a file name that has an extension
const FILE_RE = new RegExp(
  `(?<![A-Za-z0-9_@.+~%/:-])((?:\\/|(?:\\.{1,2}\\/)+)?(?:${SEG}+\\/)*${SEG}*[A-Za-z0-9_]\\.[A-Za-z][A-Za-z0-9]{0,9})(?::(\\d{1,7})(?::(\\d{1,7}))?)?(?![A-Za-z0-9_/-])`,
  'g'
)

export function findFileLinks(line: string): FileLinkMatch[] {
  const out: FileLinkMatch[] = []
  if (line.length > 4000) return out // pathological line: not worth scanning
  FILE_RE.lastIndex = 0
  for (let m = FILE_RE.exec(line); m; m = FILE_RE.exec(line)) {
    const path = m[1] // always ends in an extension letter, so trailing punctuation is never captured
    if (/(^|\/)\.+$/.test(path)) continue
    const l = m[2] !== undefined ? Number(m[2]) : undefined
    const c = m[3] !== undefined ? Number(m[3]) : undefined
    out.push({ start: m.index, end: m.index + m[0].length, text: m[0], path, ...(l ? { line: l } : {}), ...(l && c ? { col: c } : {}) })
  }
  return out
}

/** `file:line:col` argument for `code -g`. */
export function gotoArg(realPath: string, line?: number, col?: number): string {
  if (!line) return realPath
  return col ? `${realPath}:${line}:${col}` : `${realPath}:${line}`
}
