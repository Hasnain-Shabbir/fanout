import hljs from 'highlight.js/lib/core'
import bash from 'highlight.js/lib/languages/bash'
import c from 'highlight.js/lib/languages/c'
import cpp from 'highlight.js/lib/languages/cpp'
import csharp from 'highlight.js/lib/languages/csharp'
import css from 'highlight.js/lib/languages/css'
import go from 'highlight.js/lib/languages/go'
import ini from 'highlight.js/lib/languages/ini'
import java from 'highlight.js/lib/languages/java'
import javascript from 'highlight.js/lib/languages/javascript'
import json from 'highlight.js/lib/languages/json'
import kotlin from 'highlight.js/lib/languages/kotlin'
import markdown from 'highlight.js/lib/languages/markdown'
import php from 'highlight.js/lib/languages/php'
import python from 'highlight.js/lib/languages/python'
import ruby from 'highlight.js/lib/languages/ruby'
import rust from 'highlight.js/lib/languages/rust'
import scss from 'highlight.js/lib/languages/scss'
import sql from 'highlight.js/lib/languages/sql'
import swift from 'highlight.js/lib/languages/swift'
import typescript from 'highlight.js/lib/languages/typescript'
import xml from 'highlight.js/lib/languages/xml'
import yaml from 'highlight.js/lib/languages/yaml'
import type { Range } from './wordDiff'

/** Bundled with the app (no network at any point). Per-line highlighting, so a token that spans lines (block comment) is only coloured where the line itself shows it. */
const LANGS: Record<string, Parameters<typeof hljs.registerLanguage>[1]> = { bash, c, cpp, csharp, css, go, ini, java, javascript, json, kotlin, markdown, php, python, ruby, rust, scss, sql, swift, typescript, xml, yaml }
for (const [name, def] of Object.entries(LANGS)) hljs.registerLanguage(name, def)

const BY_EXT: Record<string, string> = {
  ts: 'typescript', tsx: 'typescript', mts: 'typescript', cts: 'typescript',
  js: 'javascript', jsx: 'javascript', mjs: 'javascript', cjs: 'javascript',
  json: 'json', jsonc: 'json', css: 'css', scss: 'scss', less: 'scss',
  html: 'xml', htm: 'xml', xml: 'xml', svg: 'xml', vue: 'xml', svelte: 'xml',
  md: 'markdown', mdx: 'markdown', yml: 'yaml', yaml: 'yaml', toml: 'ini', ini: 'ini',
  sh: 'bash', zsh: 'bash', bash: 'bash', py: 'python', rb: 'ruby', go: 'go', rs: 'rust',
  java: 'java', kt: 'kotlin', swift: 'swift', php: 'php', c: 'c', h: 'c', cpp: 'cpp', cc: 'cpp', hpp: 'cpp', cs: 'csharp', sql: 'sql'
}

export function languageFor(path: string): string | null {
  const name = path.slice(path.lastIndexOf('/') + 1).toLowerCase()
  if (name === 'dockerfile' || name === 'makefile') return 'bash'
  const dot = name.lastIndexOf('.')
  return dot >= 0 ? (BY_EXT[name.slice(dot + 1)] ?? null) : null
}

/** The language of a fenced block: a highlighter name ("typescript") or a file extension ("ts"). */
export function languageNamed(name: string): string | null {
  const n = name.toLowerCase()
  if (n === 'shell') return 'bash'
  return Object.hasOwn(LANGS, n) ? n : (BY_EXT[n] ?? null)
}

export interface Seg {
  text: string
  /** Token colour class (VS Code Dark+ names, see `.tk-*` in styles/diff.css). */
  cls?: string
  /** Inside a word-diff range: drawn with the darker changed-text background. */
  changed?: boolean
}

const ENT: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#x27;': "'", '&#39;': "'" }
const unescape = (s: string) => s.replace(/&(?:amp|lt|gt|quot|#x27|#39);/g, (m) => ENT[m])

/** hljs scope list -> one of our token classes. */
export function tokenClass(scopes: string[]): string | undefined {
  const all = scopes.join(' ')
  if (/\bclass_\b|hljs-type\b|hljs-built_in\b/.test(all)) return 'tk-type'
  if (/hljs-title\b/.test(all) && /\bfunction_\b/.test(all)) return 'tk-fn'
  if (/hljs-title\b/.test(all)) return 'tk-fn'
  if (/hljs-(?:keyword|literal|selector-tag|tag|name|doctag|section|bullet)\b/.test(all)) return 'tk-kw'
  if (/hljs-(?:string|regexp|template-tag|addition|selector-attr|selector-pseudo)\b/.test(all)) return /hljs-regexp/.test(all) ? 'tk-re' : 'tk-str'
  if (/hljs-(?:number|symbol)\b/.test(all)) return 'tk-num'
  if (/hljs-comment\b|hljs-quote\b/.test(all)) return 'tk-cm'
  if (/hljs-(?:attr|attribute|variable|params|property|selector-class|selector-id|template-variable)\b/.test(all)) return 'tk-var'
  if (/hljs-meta\b/.test(all)) return 'tk-meta'
  return undefined
}

/** Parse hljs's flat/nested `<span class="hljs-x">…</span>` output into segments (no DOM; text stays text, never HTML). */
export function parseHljs(html: string): Seg[] {
  const out: Seg[] = []
  const stack: string[][] = []
  const re = /<span class="([^"]*)">|<\/span>|([^<]+)/g
  let m: RegExpExecArray | null
  while ((m = re.exec(html))) {
    if (m[1] !== undefined) stack.push(m[1].split(/\s+/))
    else if (m[2] === undefined) stack.pop()
    else {
      const cls = stack.length ? tokenClass(stack.flat()) : undefined
      const text = unescape(m[2])
      const last = out[out.length - 1]
      if (last && last.cls === cls) last.text += text
      else out.push({ text, cls })
    }
  }
  return out
}

/** Colour one line of code. Falls back to a single plain segment for unknown languages or any highlighter failure. */
export function highlightLine(text: string, lang: string | null): Seg[] {
  if (!lang || !text.trim() || text.length > 2000) return [{ text }]
  try {
    return parseHljs(hljs.highlight(text, { language: lang, ignoreIllegals: true }).value)
  } catch {
    return [{ text }]
  }
}

/** Mark the parts of `segs` that fall inside `ranges` (sorted, merged) as changed, splitting segments at the borders. */
export function applyRanges(segs: Seg[], ranges: Range[] | undefined): Seg[] {
  if (!ranges || ranges.length === 0) return segs
  const out: Seg[] = []
  let pos = 0
  for (const s of segs) {
    let from = 0
    while (from < s.text.length) {
      const abs = pos + from
      const r = ranges.find(([, e]) => e > abs)
      const inside = !!r && r[0] <= abs
      const stop = !r ? s.text.length : inside ? Math.min(s.text.length, r[1] - pos) : Math.min(s.text.length, r[0] - pos)
      out.push({ text: s.text.slice(from, stop), cls: s.cls, changed: inside || undefined })
      from = stop
    }
    pos += s.text.length
  }
  return out
}
