/** Pure helpers for the diff pane: parse a unified diff into lines, pair them for a side-by-side view. */

import { wordDiff, type Range } from './wordDiff'

export type DiffLineKind = 'hunk' | 'add' | 'del' | 'ctx' | 'meta' | 'note'

export interface DiffLine {
  kind: DiffLineKind
  text: string
  oldNo?: number
  newNo?: number
  /** Changed character ranges inside this line, when it pairs with a line on the other side (see annotateWordDiff). */
  ranges?: Range[]
}

/** Header lines worth showing (renames, mode changes); the noisy ones (diff --git, index, ---/+++) are dropped. */
const META = /^(rename from|rename to|copy from|copy to|new file mode|deleted file mode|old mode|new mode|similarity index|Binary files)/

export function parsePatch(patch: string): DiffLine[] {
  const out: DiffLine[] = []
  let oldNo = 0
  let newNo = 0
  let inHunk = false
  const lines = patch.split('\n')
  if (lines[lines.length - 1] === '') lines.pop()
  for (const line of lines) {
    const h = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@ ?(.*)$/.exec(line)
    if (h) {
      oldNo = Number(h[1])
      newNo = Number(h[2])
      inHunk = true
      out.push({ kind: 'hunk', text: h[3] ? `${h[3]}` : '' , oldNo, newNo })
      continue
    }
    if (!inHunk) {
      if (META.test(line)) out.push({ kind: 'meta', text: line })
      continue
    }
    if (line.startsWith('diff --git ')) {
      inHunk = false // a second file in the same patch (not produced by our per-file calls, but be safe)
      continue
    }
    const c = line[0]
    if (c === '+') out.push({ kind: 'add', text: line.slice(1), newNo: newNo++ })
    else if (c === '-') out.push({ kind: 'del', text: line.slice(1), oldNo: oldNo++ })
    else if (c === '\\') out.push({ kind: 'note', text: line.slice(1).trim() })
    else out.push({ kind: 'ctx', text: line.slice(1), oldNo: oldNo++, newNo: newNo++ })
  }
  return out
}

/**
 * Pair each deleted line with the added line at the same position in its change block and mark the characters that differ
 * (the darker highlight VS Code draws inside a modified line). Mutates `lines`; unpaired or very different lines stay whole-line.
 */
export function annotateWordDiff(lines: DiffLine[]): DiffLine[] {
  for (let i = 0; i < lines.length; ) {
    if (lines[i].kind !== 'del') {
      i++
      continue
    }
    const dels: DiffLine[] = []
    const adds: DiffLine[] = []
    while (i < lines.length && lines[i].kind === 'del') dels.push(lines[i++])
    while (i < lines.length && lines[i].kind === 'add') adds.push(lines[i++])
    for (let k = 0; k < Math.min(dels.length, adds.length); k++) {
      const r = wordDiff(dels[k].text, adds[k].text)
      if (r) {
        dels[k].ranges = r.a
        adds[k].ranges = r.b
      }
    }
  }
  return lines
}

export interface SplitRow {
  left?: DiffLine
  right?: DiffLine
  /** Full-width row (hunk header, meta, note). */
  span?: DiffLine
}

/** Pair deleted and added lines of the same change block side by side; context appears on both sides. */
export function toSplit(lines: DiffLine[]): SplitRow[] {
  const rows: SplitRow[] = []
  for (let i = 0; i < lines.length; ) {
    const l = lines[i]
    if (l.kind === 'hunk' || l.kind === 'meta' || l.kind === 'note') {
      rows.push({ span: l })
      i++
    } else if (l.kind === 'ctx') {
      rows.push({ left: l, right: l })
      i++
    } else {
      const dels: DiffLine[] = []
      const adds: DiffLine[] = []
      while (i < lines.length && lines[i].kind === 'del') dels.push(lines[i++])
      while (i < lines.length && lines[i].kind === 'add') adds.push(lines[i++])
      if (dels.length === 0 && adds.length === 0) {
        i++ // defensive: never loop forever on an unexpected kind
        continue
      }
      for (let k = 0; k < Math.max(dels.length, adds.length); k++) rows.push({ left: dels[k], right: adds[k] })
    }
  }
  return rows
}
