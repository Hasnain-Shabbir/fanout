/** Intra-line ("word") diff, like the darker highlight VS Code draws over the changed part of a modified line. Pure. */
export type Range = [start: number, end: number]

const TOKEN = /\s+|\w+|[^\s\w]/g
const MAX_TOKENS = 300 // quadratic LCS: bound it (long minified lines simply get no word highlight)

const tokens = (s: string): { t: string; at: number }[] => {
  const out: { t: string; at: number }[] = []
  for (const m of s.matchAll(TOKEN)) out.push({ t: m[0], at: m.index ?? 0 })
  return out
}

function merge(r: Range[]): Range[] {
  const out: Range[] = []
  for (const [s, e] of r) {
    const last = out[out.length - 1]
    if (last && s <= last[1]) last[1] = Math.max(last[1], e)
    else out.push([s, e])
  }
  return out
}

/**
 * Character ranges that differ in `a` (old) and `b` (new). Returns null when a word highlight would not help
 * (a line pair that is mostly different, or too long): the whole line is already coloured.
 */
export function wordDiff(a: string, b: string): { a: Range[]; b: Range[] } | null {
  if (a === b) return { a: [], b: [] }
  const ta = tokens(a)
  const tb = tokens(b)
  if (ta.length > MAX_TOKENS || tb.length > MAX_TOKENS) return null
  const n = ta.length
  const m = tb.length
  const dp: Uint16Array[] = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1))
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = ta[i].t === tb[j].t ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1])
  const ra: Range[] = []
  const rb: Range[] = []
  let i = 0
  let j = 0
  let matched = 0 // shared non-whitespace tokens (spaces match everywhere and say nothing about similarity)
  while (i < n || j < m) {
    if (i < n && j < m && ta[i].t === tb[j].t) {
      if (ta[i].t.trim()) matched++
      i++
      j++
    } else if (j < m && (i === n || dp[i][j + 1] >= dp[i + 1][j])) {
      rb.push([tb[j].at, tb[j].at + tb[j].t.length])
      j++
    } else {
      ra.push([ta[i].at, ta[i].at + ta[i].t.length])
      i++
    }
  }
  // Mostly-different pair: highlighting nearly everything is noise.
  const words = (t: { t: string }[]) => t.filter((x) => x.t.trim()).length
  if (matched < Math.min(words(ta), words(tb)) * 0.3) return null
  return { a: merge(ra), b: merge(rb) }
}
