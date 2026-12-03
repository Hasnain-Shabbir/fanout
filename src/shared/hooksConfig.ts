/**
 * Pure logic for the opt-in "status hooks" installer: merge our hook entries into (or remove them from) a
 * project's `.claude/settings.local.json`, and show exactly what would change. No fs, no Electron.
 *
 * Rules: preserve every existing key and hook; only ever add or remove handlers whose command is OUR script
 * (`fanout-hook.sh <Event>`); refuse (never overwrite) a file that is not valid JSON or has an unexpected
 * `hooks` shape; the output is always valid JSON.
 */

/** Basename of the script the app writes under its own data dir. Ownership of a hook handler = its command runs this script. */
export const HOOK_SCRIPT_NAME = 'fanout-hook.sh'
/** Name used before the rename. Entries written by older builds still count as ours, so remove and re-apply replace them. */
const LEGACY_HOOK_SCRIPT_NAME = 'wt-claude-hook.sh'

/**
 * Events we subscribe to. Chosen from the hooks reference for the installed Claude Code (2.1.x):
 *  - UserPromptSubmit: a turn starts -> working
 *  - PermissionRequest: fires the moment a permission dialog appears (Notification/permission_prompt waits ~6s) -> needs input
 *  - Notification: permission_prompt / elicitation_* -> needs input, idle_prompt -> idle
 *  - Stop / StopFailure: the turn ended -> idle (Stop does NOT fire on a user interrupt: heuristics cover that gap)
 *  - SessionStart: Claude is up and waiting -> idle
 * Deliberately NOT Pre/PostToolUse: they fire on every tool call and would spawn a process each time.
 */
export const HOOK_EVENTS = ['SessionStart', 'UserPromptSubmit', 'PermissionRequest', 'Notification', 'Stop', 'StopFailure'] as const
export type HookEventName = (typeof HOOK_EVENTS)[number]

export const SETTINGS_REL_PATH = '.claude/settings.local.json'

/** POSIX single-quote (same as claude/command.ts shQuote; duplicated here to keep this module dependency-free). */
const q = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`

export function hookCommand(scriptPath: string, event: HookEventName): string {
  return `${q(scriptPath)} ${event}`
}

const SCRIPT_NAMES = [HOOK_SCRIPT_NAME, LEGACY_HOOK_SCRIPT_NAME].map((n) => n.replace(/\./g, '\\.')).join('|')
const OURS = new RegExp(`/(?:${SCRIPT_NAMES})'? +(?:${HOOK_EVENTS.join('|')})\\s*$`)

/** Is this a handler we own? Only `command` handlers that run our script with one of our event names. */
export function isOurHandler(h: unknown): boolean {
  if (!h || typeof h !== 'object') return false
  const o = h as Record<string, unknown>
  return o.type === 'command' && typeof o.command === 'string' && OURS.test(o.command)
}

export function desiredHandler(scriptPath: string, event: HookEventName): Record<string, unknown> {
  // async: never block Claude on us. timeout: belt and braces (ignored for async hooks by Claude Code).
  return { type: 'command', command: hookCommand(scriptPath, event), async: true, timeout: 5 }
}

type Json = Record<string, unknown>
const isObj = (v: unknown): v is Json => !!v && typeof v === 'object' && !Array.isArray(v)

export type Plan =
  | { ok: true; changed: boolean; before: string; after: string; diff: string; summary: string }
  | { ok: false; error: string }

/** Serialize the way we write files: 2-space JSON + trailing newline. */
export const serialize = (v: unknown) => JSON.stringify(v, null, 2) + '\n'

function parseSettings(existing: string | null): { ok: true; obj: Json; before: string } | { ok: false; error: string } {
  if (existing === null || existing.trim() === '') return { ok: true, obj: {}, before: '' }
  let raw: unknown
  try {
    raw = JSON.parse(existing)
  } catch (e) {
    return { ok: false, error: `${SETTINGS_REL_PATH} is not valid JSON (${(e as Error).message}); it will not be touched. Fix or remove it first.` }
  }
  if (!isObj(raw)) return { ok: false, error: `${SETTINGS_REL_PATH} is not a JSON object; it will not be touched.` }
  if (raw.hooks !== undefined && !isObj(raw.hooks)) return { ok: false, error: `"hooks" in ${SETTINGS_REL_PATH} is not an object; it will not be touched.` }
  const hooks = (raw.hooks ?? {}) as Json
  for (const [ev, groups] of Object.entries(hooks)) {
    if (!Array.isArray(groups)) return { ok: false, error: `hooks.${ev} in ${SETTINGS_REL_PATH} is not an array; it will not be touched.` }
    for (const g of groups) {
      if (!isObj(g) || (g.hooks !== undefined && !Array.isArray(g.hooks))) return { ok: false, error: `hooks.${ev} in ${SETTINGS_REL_PATH} has an unexpected shape; it will not be touched.` }
    }
  }
  return { ok: true, obj: raw, before: existing }
}

/** Remove our handlers from one event's matcher groups; drops groups that only held ours. Returns [groups, removedCount]. */
function stripOurs(groups: unknown[]): [unknown[], number] {
  let removed = 0
  const out: unknown[] = []
  for (const g of groups) {
    const o = g as Json
    const hs = Array.isArray(o.hooks) ? o.hooks : []
    const keep = hs.filter((h) => !isOurHandler(h))
    const dropped = hs.length - keep.length
    removed += dropped
    if (dropped > 0 && keep.length === 0) continue // group existed only for us
    out.push(dropped > 0 ? { ...o, hooks: keep } : g)
  }
  return [out, removed]
}

function finish(obj: Json, before: string, summary: string, existingWasEmpty: boolean): Plan {
  const after = serialize(obj)
  // Compare semantically, not by bytes: if nothing changed we must not rewrite (and reformat) the user's file.
  const changed = existingWasEmpty ? Object.keys(obj).length > 0 : !sameJson(before, after)
  return { ok: true, changed, before, after: changed ? after : before, diff: changed ? unifiedDiff(before, after) : '', summary }
}

const sameJson = (a: string, b: string) => {
  try {
    return JSON.stringify(JSON.parse(a)) === JSON.stringify(JSON.parse(b))
  } catch {
    return false
  }
}

export function planInstall(existing: string | null, scriptPath: string): Plan {
  const p = parseSettings(existing)
  if (!p.ok) return p
  const obj = structuredClone(p.obj)
  const hooks = (isObj(obj.hooks) ? obj.hooks : {}) as Json
  let added = 0
  for (const ev of HOOK_EVENTS) {
    const want = desiredHandler(scriptPath, ev)
    const groups = (Array.isArray(hooks[ev]) ? hooks[ev] : []) as unknown[]
    const ours = groups.flatMap((g) => ((g as Json).hooks as unknown[] | undefined) ?? []).filter(isOurHandler)
    if (ours.length === 1 && JSON.stringify(ours[0]) === JSON.stringify(want)) continue // already exactly as we'd write it
    const [rest] = stripOurs(groups)
    hooks[ev] = [...rest, { hooks: [want] }]
    added++
  }
  obj.hooks = hooks
  return finish(obj, p.before, added ? `Add or update ${added} of ${HOOK_EVENTS.length} status hooks.` : 'Status hooks are already installed.', p.before === '')
}

export function planRemove(existing: string | null): Plan {
  const p = parseSettings(existing)
  if (!p.ok) return p
  if (existing === null || existing.trim() === '') return { ok: true, changed: false, before: '', after: '', diff: '', summary: 'No settings file: nothing to remove.' }
  const obj = structuredClone(p.obj)
  let removed = 0
  if (isObj(obj.hooks)) {
    const hooks = obj.hooks
    for (const ev of Object.keys(hooks)) {
      const [rest, n] = stripOurs(hooks[ev] as unknown[])
      removed += n
      if (n === 0) continue
      if (rest.length) hooks[ev] = rest
      else delete hooks[ev] // we emptied it: do not leave an empty array behind
    }
    if (removed > 0 && Object.keys(hooks).length === 0) delete obj.hooks // ours was all of it
  }
  return finish(obj, p.before, removed ? `Remove ${removed} status hook${removed === 1 ? '' : 's'} added by Fanout.` : 'No Fanout status hooks found.', false)
}

export type HookInstallState = 'none' | 'partial' | 'installed' | 'invalid'

export function hookState(existing: string | null): HookInstallState {
  const p = parseSettings(existing)
  if (!p.ok) return 'invalid'
  const hooks = (isObj(p.obj.hooks) ? p.obj.hooks : {}) as Json
  const have = HOOK_EVENTS.filter((ev) => (Array.isArray(hooks[ev]) ? hooks[ev] : []).some((g) => Array.isArray((g as Json).hooks) && ((g as Json).hooks as unknown[]).some(isOurHandler)))
  return have.length === 0 ? 'none' : have.length === HOOK_EVENTS.length ? 'installed' : 'partial'
}

/** Short stable digest (FNV-1a) so main can verify the file still has the content the user reviewed. */
export function digest(text: string | null): string {
  let h = 0x811c9dc5
  const s = text ?? '\u0000missing'
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return `${s.length}:${h.toString(16)}`
}

/** Unified-style diff (3 lines of context) between two texts. Empty string when equal. */
export function unifiedDiff(a: string, b: string, context = 3): string {
  const A = a === '' ? [] : a.replace(/\n$/, '').split('\n')
  const B = b === '' ? [] : b.replace(/\n$/, '').split('\n')
  // LCS table (files are tiny: settings JSON).
  const n = A.length
  const m = B.length
  const L: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0))
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1])
  type Op = { t: ' ' | '+' | '-'; s: string }
  const ops: Op[] = []
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (A[i] === B[j]) ops.push({ t: ' ', s: A[i++] }), j++
    else if (L[i + 1][j] >= L[i][j + 1]) ops.push({ t: '-', s: A[i++] })
    else ops.push({ t: '+', s: B[j++] })
  }
  while (i < n) ops.push({ t: '-', s: A[i++] })
  while (j < m) ops.push({ t: '+', s: B[j++] })
  if (!ops.some((o) => o.t !== ' ')) return ''
  const out: string[] = []
  const keep = new Array<boolean>(ops.length).fill(false)
  ops.forEach((o, k) => {
    if (o.t === ' ') return
    for (let x = Math.max(0, k - context); x <= Math.min(ops.length - 1, k + context); x++) keep[x] = true
  })
  let skipped = false
  ops.forEach((o, k) => {
    if (!keep[k]) {
      skipped = true
      return
    }
    if (skipped) out.push('  …')
    skipped = false
    out.push(`${o.t} ${o.s}`)
  })
  if (skipped) out.push('  …')
  return out.join('\n')
}
