/** Subsequence fuzzy match. Higher score = better. Returns null when `query` isn't a subsequence. */
export function fuzzyScore(query: string, text: string): number | null {
  const q = query.toLowerCase().replace(/\s+/g, '')
  if (!q) return 0
  const t = text.toLowerCase()
  let score = 0
  let ti = 0
  let prev = -2
  for (const ch of q) {
    const at = t.indexOf(ch, ti)
    if (at === -1) return null
    score += 1
    if (at === prev + 1) score += 4 // consecutive run
    if (at === 0 || /[\s/\-_.:]/.test(t[at - 1])) score += 3 // word boundary
    score -= Math.min(at - ti, 8) * 0.1 // small penalty for gaps
    prev = at
    ti = at + 1
  }
  if (t.startsWith(q)) score += 6
  else if (t.includes(q)) score += 3 // contiguous substring beats scattered letters
  return score - t.length * 0.01 // prefer shorter candidates on ties
}

export function fuzzyRank<T>(items: T[], query: string, text: (i: T) => string): T[] {
  if (!query.trim()) return items
  return items
    .map((item, idx) => ({ item, idx, s: fuzzyScore(query, text(item)) }))
    .filter((x): x is { item: T; idx: number; s: number } => x.s !== null)
    .sort((a, b) => b.s - a.s || a.idx - b.idx)
    .map((x) => x.item)
}
