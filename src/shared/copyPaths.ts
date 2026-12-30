/**
 * "Copy into new worktrees" patterns (per project). Pure and shared: the renderer shows inline errors, main re-validates
 * and is the authority. A pattern is a path relative to the main checkout, e.g. `.claude`, `.agents`, `config/local.json`
 * or `.env*` (a single `*` wildcard is allowed in the LAST segment only). Never absolute, never `..`, never inside `.git`.
 */

export const DEFAULT_COPY_PATHS: readonly string[] = ['.env*', '.claude', '.agents', 'CLAUDE.local.md']
/** Copying is on until the user turns it off: without it a new worktree has no local config or skills. */
export const copiesLocalFiles = (p: { copyEnv?: boolean }): boolean => p.copyEnv !== false
export const MAX_COPY_PATTERNS = 30
export const MAX_PATTERN_LEN = 200

type Result<T> = { ok: true; value: T } | { ok: false; error: string }
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/
const SEGMENT_OK = /^[A-Za-z0-9._*@+ -]+$/

export function validateCopyPatterns(v: unknown): Result<string[]> {
  if (!Array.isArray(v)) return { ok: false, error: 'Copy list must be a list of paths' }
  if (v.length > MAX_COPY_PATTERNS) return { ok: false, error: `At most ${MAX_COPY_PATTERNS} entries` }
  const out: string[] = []
  for (const raw of v) {
    if (typeof raw !== 'string') return { ok: false, error: 'Every entry must be text' }
    const p = raw.trim().replace(/\/+$/, '')
    if (!p) continue
    if (p.length > MAX_PATTERN_LEN) return { ok: false, error: `"${p.slice(0, 30)}…" is longer than ${MAX_PATTERN_LEN} characters` }
    if (CONTROL.test(p)) return { ok: false, error: 'Entries cannot contain control characters' }
    if (p.startsWith('/') || p.startsWith('~')) return { ok: false, error: `"${p}" must be relative to the main checkout (no leading / or ~)` }
    const segs = p.split('/')
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i]
      if (s === '' || s === '.' || s === '..') return { ok: false, error: `"${p}": no empty, "." or ".." parts` }
      if (s.toLowerCase() === '.git') return { ok: false, error: `"${p}": the .git folder is never copied` }
      if (!SEGMENT_OK.test(s)) return { ok: false, error: `"${p}": only letters, digits and . _ - @ + * space are allowed` }
      if (s.includes('*') && (i !== segs.length - 1 || s.split('*').length > 2)) return { ok: false, error: `"${p}": one * is allowed, in the last part only` }
      if (s === '*') return { ok: false, error: `"${p}": a bare * would copy everything; name the files (e.g. .env*)` }
    }
    if (!out.includes(p)) out.push(p)
  }
  return { ok: true, value: out }
}

/** Matcher for one path segment that may contain a single `*`. */
export function segmentMatcher(seg: string): (name: string) => boolean {
  const i = seg.indexOf('*')
  if (i < 0) return (n) => n === seg
  const pre = seg.slice(0, i)
  const post = seg.slice(i + 1)
  return (n) => n.length >= pre.length + post.length && n.startsWith(pre) && n.endsWith(post)
}
