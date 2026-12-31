/**
 * Key bindings, pure and shared (renderer for matching + inline errors, main re-validates through sanitizeSettings).
 *
 * Two kinds:
 *  - app shortcuts: action id -> combo (must include Cmd so normal typing and terminal control keys are never stolen);
 *  - terminal keys: combo -> text typed into the terminal (e.g. Shift+Enter -> newline for Claude, Cmd+Backspace -> delete line).
 * Combos are written "Cmd+Shift+P" and matched on `KeyboardEvent.code`, so they work on any keyboard layout.
 */

export interface AppAction {
  id: string
  label: string
  combo: string
}

/** Default app shortcuts. Cmd+1..9 (jump to worktree) stay fixed. */
export const APP_ACTIONS: readonly AppAction[] = [
  { id: 'go-to-file', label: 'Go to file', combo: 'Cmd+P' },
  { id: 'search-files', label: 'Search in files', combo: 'Cmd+Shift+F' },
  { id: 'quick-switch', label: 'Quick switcher (worktrees)', combo: 'Cmd+Shift+P' },
  { id: 'new-shell', label: 'New shell tab', combo: 'Cmd+T' },
  { id: 'group-files', label: 'Edit files of this worktree’s group', combo: 'Cmd+Shift+G' },
  { id: 'new-claude', label: 'New Claude session', combo: 'Cmd+Shift+T' },
  { id: 'close-tab', label: 'Close tab', combo: 'Cmd+W' },
  { id: 'new-worktree', label: 'New worktree', combo: 'Cmd+N' },
  { id: 'next-attention', label: 'Next session needing input', combo: 'Cmd+J' },
  { id: 'toggle-sidebar', label: 'Toggle sidebar', combo: 'Cmd+B' },
  { id: 'toggle-split', label: 'Split right / close pane', combo: 'Cmd+\\' },
  { id: 'split-down', label: 'Split down', combo: 'Cmd+Shift+\\' },
  { id: 'prev-worktree', label: 'Previous worktree', combo: 'Cmd+Shift+[' },
  { id: 'next-worktree', label: 'Next worktree', combo: 'Cmd+Shift+]' },
  { id: 'open-editor', label: 'Open in VS Code', combo: 'Cmd+Shift+O' },
  { id: 'open-diff', label: 'View changes (diff)', combo: 'Cmd+Shift+D' },
  { id: 'open-review', label: 'Review changes (focused)', combo: 'Cmd+Shift+R' },
  { id: 'open-settings', label: 'Settings', combo: 'Cmd+,' }
]

/** Default terminal keys (what iTerm2-style shells expect). Shift+Enter = ESC CR: Claude Code reads it as a newline. */
export const DEFAULT_TERMINAL_KEYS: Readonly<Record<string, string>> = {
  'Shift+Enter': '\x1b\r',
  'Cmd+Backspace': '\x15',
  'Cmd+Left': '\x01',
  'Cmd+Right': '\x05'
}

const NAMED: Record<string, string> = {
  Enter: 'Enter',
  Backspace: 'Backspace',
  Tab: 'Tab',
  Space: 'Space',
  Escape: 'Escape',
  Delete: 'Delete',
  Left: 'ArrowLeft',
  Right: 'ArrowRight',
  Up: 'ArrowUp',
  Down: 'ArrowDown',
  Home: 'Home',
  End: 'End',
  PageUp: 'PageUp',
  PageDown: 'PageDown',
  '\\': 'Backslash',
  '[': 'BracketLeft',
  ']': 'BracketRight',
  ',': 'Comma',
  '.': 'Period',
  '/': 'Slash',
  ';': 'Semicolon',
  "'": 'Quote',
  '-': 'Minus',
  '=': 'Equal',
  '`': 'Backquote'
}
const CODE_TO_TOKEN: Record<string, string> = Object.fromEntries(Object.entries(NAMED).map(([t, c]) => [c, t]))

export interface Combo {
  meta: boolean
  ctrl: boolean
  alt: boolean
  shift: boolean
  code: string
}

const tokenToCode = (t: string): string | null => {
  if (/^[A-Za-z]$/.test(t)) return `Key${t.toUpperCase()}`
  if (/^[0-9]$/.test(t)) return `Digit${t}`
  if (/^F([1-9]|1[0-2])$/i.test(t)) return t.toUpperCase()
  return NAMED[t] ?? NAMED[t[0]?.toUpperCase() + t.slice(1)] ?? null
}
const codeToToken = (code: string): string | null => {
  const k = /^Key([A-Z])$/.exec(code)
  if (k) return k[1]
  const d = /^Digit([0-9])$/.exec(code)
  if (d) return d[1]
  if (/^F([1-9]|1[0-2])$/.test(code)) return code
  return CODE_TO_TOKEN[code] ?? null
}

export function parseCombo(s: string): Combo | null {
  if (typeof s !== 'string') return null
  const parts = s.split('+').map((p) => p.trim())
  // "Cmd++" style is not supported: '+' is not a bindable key.
  if (parts.some((p) => p === '') || parts.length === 0) return null
  const key = parts[parts.length - 1]
  const c: Combo = { meta: false, ctrl: false, alt: false, shift: false, code: '' }
  for (const m of parts.slice(0, -1)) {
    const l = m.toLowerCase()
    if (l === 'cmd' || l === 'command' || l === 'meta') c.meta = true
    else if (l === 'ctrl' || l === 'control') c.ctrl = true
    else if (l === 'alt' || l === 'opt' || l === 'option') c.alt = true
    else if (l === 'shift') c.shift = true
    else return null
  }
  const code = tokenToCode(key)
  if (!code) return null
  c.code = code
  return c
}

/** Canonical text form: modifiers in a fixed order, then the key ("Cmd+Shift+P"). Null when the combo is not valid. */
export function formatCombo(c: Combo): string | null {
  const t = codeToToken(c.code)
  if (!t) return null
  return [c.meta && 'Cmd', c.ctrl && 'Ctrl', c.alt && 'Alt', c.shift && 'Shift', t].filter(Boolean).join('+')
}
export const canonicalCombo = (s: string): string | null => {
  const c = parseCombo(s)
  return c ? formatCombo(c) : null
}

export interface KeyLike {
  metaKey: boolean
  ctrlKey: boolean
  altKey: boolean
  shiftKey: boolean
  code: string
}
export const comboFromEvent = (e: KeyLike): string | null => formatCombo({ meta: e.metaKey, ctrl: e.ctrlKey, alt: e.altKey, shift: e.shiftKey, code: e.code })

const MODIFIER_CODES = /^(Meta|Control|Alt|Shift)(Left|Right)$/
export const isModifierOnly = (code: string) => MODIFIER_CODES.test(code)

const isPrintable = (code: string) => /^(Key[A-Z]|Digit[0-9]|Backslash|BracketLeft|BracketRight|Comma|Period|Slash|Semicolon|Quote|Minus|Equal|Backquote|Space)$/.test(code)

type Result<T> = { ok: true; value: T } | { ok: false; error: string }

const isPlainObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype

/** Already meaningful (macOS edit/window commands, terminal clear, clean copy): not available for app shortcuts. */
export const RESERVED_COMBOS: readonly string[] = ['Cmd+C', 'Cmd+Shift+C', 'Cmd+V', 'Cmd+X', 'Cmd+A', 'Cmd+Z', 'Cmd+Shift+Z', 'Cmd+K', 'Cmd+Q', 'Cmd+H', 'Cmd+M', 'Cmd+F']

/** App shortcut overrides: only known actions, valid combos that include Cmd, and no two actions on the same combo. Stored canonical. */
export function validateKeybindings(v: unknown): Result<Record<string, string>> {
  if (!isPlainObject(v)) return { ok: false, error: 'Key bindings must be an object' }
  const ids = new Set(APP_ACTIONS.map((a) => a.id))
  const out: Record<string, string> = {}
  for (const [id, raw] of Object.entries(v)) {
    if (!ids.has(id)) return { ok: false, error: `Unknown action "${id}"` }
    if (typeof raw !== 'string') return { ok: false, error: `Shortcut for ${id} must be text` }
    const c = parseCombo(raw)
    const canon = c && formatCombo(c)
    if (!c || !canon) return { ok: false, error: `"${raw}" is not a valid shortcut (example: Cmd+Shift+P)` }
    if (!c.meta) return { ok: false, error: `"${canon}" must include Cmd, so normal typing and terminal keys keep working` }
    if (RESERVED_COMBOS.includes(canon)) return { ok: false, error: `${canon} is reserved (copy, paste, clear and other built-in commands)` }
    if (/^Digit[1-9]$/.test(c.code) && !c.shift && !c.alt && !c.ctrl) return { ok: false, error: `${canon} is reserved for jumping to a worktree` }
    out[id] = canon
  }
  const merged = effectiveBindings(out)
  const seen = new Map<string, string>()
  for (const a of APP_ACTIONS) {
    const prev = seen.get(merged[a.id])
    if (prev) return { ok: false, error: `${merged[a.id]} is used by both "${labelOf(prev)}" and "${a.label}"` }
    seen.set(merged[a.id], a.id)
  }
  return { ok: true, value: out }
}
const labelOf = (id: string) => APP_ACTIONS.find((a) => a.id === id)?.label ?? id

/** Defaults with the user's overrides applied (action id -> canonical combo). Unknown/invalid override entries are ignored. */
export function effectiveBindings(overrides: Record<string, string> | undefined): Record<string, string> {
  const out: Record<string, string> = {}
  for (const a of APP_ACTIONS) out[a.id] = canonicalCombo(overrides?.[a.id] ?? '') ?? a.combo
  return out
}

/** Which app action a keydown triggers (or null). Cmd+1..9 jump to worktrees unless the user bound that digit combo. */
export function actionForEvent(e: KeyLike, overrides?: Record<string, string>): string | null {
  const combo = comboFromEvent(e)
  if (!combo) return null
  const b = effectiveBindings(overrides)
  for (const a of APP_ACTIONS) if (b[a.id] === combo) return a.id
  const digit = /^Digit([1-9])$/.exec(e.code)
  if (digit && e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey) return `jump:${digit[1]}`
  return null
}

export const MAX_SEND_LEN = 32
export const MAX_TERMINAL_KEYS = 30

/** Terminal key map: canonical combo -> text typed into the pty. Plain printable keys need a modifier (so typing is never hijacked). */
export function validateTerminalKeys(v: unknown): Result<Record<string, string>> {
  if (!isPlainObject(v)) return { ok: false, error: 'Terminal keys must be an object' }
  const entries = Object.entries(v)
  if (entries.length > MAX_TERMINAL_KEYS) return { ok: false, error: `At most ${MAX_TERMINAL_KEYS} terminal keys` }
  const out: Record<string, string> = {}
  for (const [raw, send] of entries) {
    const c = parseCombo(raw)
    const canon = c && formatCombo(c)
    if (!c || !canon) return { ok: false, error: `"${raw}" is not a valid key (example: Cmd+Backspace)` }
    const mods = c.meta || c.ctrl || c.alt || c.shift
    const isF = /^F\d+$/.test(c.code)
    if (!isF && !mods) return { ok: false, error: `${canon} needs a modifier (Cmd, Ctrl, Alt or Shift)` }
    if (isPrintable(c.code) && c.code !== 'Space' && !(c.meta || c.ctrl || c.alt)) return { ok: false, error: `${canon}: letters, digits and punctuation need Cmd, Ctrl or Alt (Shift alone is just typing a capital)` }
    if (typeof send !== 'string' || send === '') return { ok: false, error: `${canon}: nothing to send` }
    if (send.length > MAX_SEND_LEN) return { ok: false, error: `${canon}: text is longer than ${MAX_SEND_LEN} characters` }
    if (canon in out) return { ok: false, error: `${canon} is listed twice` }
    out[canon] = send
  }
  return { ok: true, value: out }
}

/** Text <-> editable escaped form (`\x1b\r`, `\n`, `\t`, `\\`) for the settings UI. */
export function encodeSend(s: string): string {
  let o = ''
  for (const ch of s) {
    const n = ch.codePointAt(0)!
    if (ch === '\\') o += '\\\\'
    else if (ch === '\r') o += '\\r'
    else if (ch === '\n') o += '\\n'
    else if (ch === '\t') o += '\\t'
    else if (n < 0x20 || n === 0x7f) o += `\\x${n.toString(16).padStart(2, '0')}`
    else o += ch
  }
  return o
}
export function decodeSend(s: string): string {
  return s.replace(/\\(x[0-9a-fA-F]{2}|r|n|t|e|\\)/g, (_m, g: string) => {
    if (g === 'r') return '\r'
    if (g === 'n') return '\n'
    if (g === 't') return '\t'
    if (g === 'e') return '\x1b'
    if (g === '\\') return '\\'
    return String.fromCharCode(parseInt(g.slice(1), 16))
  })
}
