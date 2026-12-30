/** Search across the files of a worktree: the query, the matching and the replacing. Pure; main does the file work. */

export interface SearchQuery {
  query: string
  regex: boolean
  matchCase: boolean
  wholeWord: boolean
  /** Comma-separated globs. Empty include = every file. */
  include: string
  exclude: string
}

/** One match with its line cut around it. `to` is what it becomes, when a replacement was asked for. */
export interface SearchMatch {
  line: number
  before: string
  hit: string
  after: string
  to?: string
}

export interface SearchFile {
  path: string
  /** A replace is refused when the file is no longer this old. */
  mtimeMs: number
  count: number
  /** At most MAX_SHOWN_PER_FILE of the `count`. */
  matches: SearchMatch[]
}

export interface SearchResult {
  files: SearchFile[]
  total: number
  /** Stopped early: there are more matching files than listed. */
  truncated: boolean
}

export interface ReplaceResult {
  files: number
  replaced: number
  failed: { path: string; error: string }[]
}

export const MAX_SEARCH_MATCHES = 2000
export const MAX_SHOWN_PER_FILE = 200
const MAX_QUERY = 1000

const text = (v: unknown, max = MAX_QUERY): v is string => typeof v === 'string' && v.length <= max && !v.includes('\0')

export function validateQuery(v: unknown): SearchQuery {
  const q = v as SearchQuery
  if (!q || !text(q.query) || !q.query || q.query.includes('\n')) throw new Error('Type something to search for')
  if (!text(q.include) || !text(q.exclude)) throw new Error('Invalid file filter')
  return { query: q.query, regex: q.regex === true, matchCase: q.matchCase === true, wholeWord: q.wholeWord === true, include: q.include, exclude: q.exclude }
}

export const validateReplacement = (v: unknown): string => {
  if (!text(v, 10_000)) throw new Error('Invalid replacement')
  return v
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

export function buildPattern(q: SearchQuery): RegExp {
  const source = q.regex ? q.query : escape(q.query)
  try {
    return new RegExp(q.wholeWord ? `(?<!\\w)(?:${source})(?!\\w)` : source, q.matchCase ? 'g' : 'gi')
  } catch (e) {
    throw new Error(`Not a valid regular expression: ${(e as Error).message.replace(/^Invalid regular expression: /, '')}`)
  }
}

/** `*` and `?` stay inside one folder, `**` crosses folders, `{a,b}` is either. */
function globSource(glob: string): string {
  let out = ''
  let braces = 0
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i]
    if (c === '*' && glob[i + 1] === '*') {
      const slash = glob[i + 2] === '/'
      out += slash ? '(?:.*/)?' : '.*'
      i += slash ? 2 : 1
    } else if (c === '*') out += '[^/]*'
    else if (c === '?') out += '[^/]'
    else if (c === '{') (braces++, (out += '(?:'))
    else if (c === '}' && braces) (braces--, (out += ')'))
    else if (c === ',' && braces) out += '|'
    else out += escape(c)
  }
  return out + ')'.repeat(braces)
}

/** Commas separate globs, except inside braces. */
const splitGlobs = (list: string) => (list.match(/(?:\{[^}]*\}|[^,])+/g) ?? []).map((g) => g.trim().replace(/^\.\//, '').replace(/\/+$/, '')).filter(Boolean)

function anyGlob(list: string): ((path: string) => boolean) | null {
  const res = splitGlobs(list).map((g) => {
    // Without a slash it names a file or folder anywhere; with one it is read from the worktree root.
    const start = g.includes('/') ? '^' : '(?:^|/)'
    return new RegExp(`${start}${globSource(g.replace(/^\//, ''))}(?:/|$)`)
  })
  return res.length ? (path) => res.some((r) => r.test(path)) : null
}

export function pathFilter(include: string, exclude: string): (path: string) => boolean {
  const yes = anyGlob(include)
  const no = anyGlob(exclude)
  return (path) => (!yes || yes(path)) && !no?.(path)
}

export interface LineMatch {
  index: number
  text: string
  to?: string
}

/** Matches of one line. Empty matches (`^`, `a*`) are skipped: there is nothing to show or replace. */
export function matchLine(line: string, pattern: RegExp, replacement?: string, regex = false): LineMatch[] {
  const sticky = regex && replacement !== undefined ? new RegExp(pattern.source, pattern.flags.replace('g', 'y')) : null
  return [...line.matchAll(pattern)]
    .filter((m) => m[0].length > 0)
    .map((m) => {
      if (replacement === undefined) return { index: m.index, text: m[0] }
      if (!sticky) return { index: m.index, text: m[0], to: replacement }
      // Replacing at this position alone gives `$1`, `$&` and the rest their usual meaning.
      sticky.lastIndex = m.index
      const whole = line.replace(sticky, replacement)
      return { index: m.index, text: m[0], to: whole.slice(m.index, whole.length - (line.length - m.index - m[0].length)) }
    })
}

/** Line endings are kept as they are. */
export function replaceContent(content: string, pattern: RegExp, replacement: string, regex: boolean): { content: string; count: number } {
  let count = 0
  const lines = content.split('\n').map((raw) => {
    const cr = raw.endsWith('\r') ? '\r' : ''
    const line = cr ? raw.slice(0, -1) : raw
    const found = matchLine(line, pattern, replacement, regex)
    if (!found.length) return raw
    count += found.length
    let out = ''
    let at = 0
    for (const m of found) {
      out += line.slice(at, m.index) + m.to
      at = m.index + m.text.length
    }
    return out + line.slice(at) + cr
  })
  return { content: lines.join('\n'), count }
}
