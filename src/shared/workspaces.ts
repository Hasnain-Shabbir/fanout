import { isAppThemeId } from './appThemes'
import type { LastSession, SavedNode, SavedTab, SavedWorkspace } from './types'

/**
 * Strict validation of a saved workspace (a saved screen layout). Shared by main (the authority: it re-validates what the
 * renderer sends, and everything read back from config) and the renderer. Pure. A workspace never carries commands or terminal
 * text: only tab kinds, ids that main re-checks when a tab is opened, titles and numbers.
 */
export const MAX_WORKSPACES = 30
export const MAX_SAVED_TABS = 40
export const MAX_SAVED_PANES = 9
const MAX_TITLE = 80
const MAX_PATH = 1024
const KINDS = ['claude', 'shell', 'chat', 'diff', 'reply', 'files', 'gfiles'] as const
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const NODE_ID_RE = /^[ps]\d{1,6}$/
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/

type Result = { ok: true; value: SavedWorkspace } | { ok: false; error: string }
const fail = (error: string): Result => ({ ok: false, error })
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const str = (v: unknown, max: number): string | null => (typeof v === 'string' && v.length <= max && !CONTROL.test(v) ? v : null)

function readTab(v: unknown, known: ReadonlySet<string> | undefined): SavedTab | string {
  if (!isObj(v)) return 'A tab is not an object'
  if (!(KINDS as readonly unknown[]).includes(v.kind)) return 'Unknown tab kind'
  const projectId = str(v.projectId, 200)
  if (!projectId) return 'A tab has no project'
  if (known && !known.has(projectId)) return 'A tab belongs to an unknown project'
  const worktreePath = str(v.worktreePath, MAX_PATH)
  if (!worktreePath || !worktreePath.startsWith('/')) return 'A tab has no worktree path'
  const title = typeof v.title === 'string' ? v.title.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, MAX_TITLE) : ''
  if (v.kind === 'gfiles' && v.groupId === undefined) return 'A group files tab has no group'
  const tab: SavedTab = { kind: v.kind as SavedTab['kind'], projectId, worktreePath, title: title || String(v.kind) }
  if (v.sessionId !== undefined) {
    if ((v.kind !== 'claude' && v.kind !== 'chat') || typeof v.sessionId !== 'string' || !UUID_RE.test(v.sessionId)) return 'Invalid session id'
    tab.sessionId = v.sessionId
  }
  if (v.groupId !== undefined) {
    const g = str(v.groupId, 100)
    if (!g || (v.kind !== 'claude' && v.kind !== 'gfiles')) return 'Invalid group id'
    tab.groupId = g
  }
  return tab
}

function readNode(v: unknown, depth: number, leaves: string[], all: Set<string>): SavedNode | string {
  if (depth > MAX_SAVED_PANES || !isObj(v) || typeof v.id !== 'string' || !NODE_ID_RE.test(v.id) || all.has(v.id)) return 'Invalid layout'
  all.add(v.id)
  if (v.t === 'leaf') {
    leaves.push(v.id)
    return { t: 'leaf', id: v.id }
  }
  if (v.t !== 'split' || (v.dir !== 'row' && v.dir !== 'col') || typeof v.ratio !== 'number' || !Number.isFinite(v.ratio)) return 'Invalid layout'
  const a = readNode(v.a, depth + 1, leaves, all)
  if (typeof a === 'string') return a
  const b = readNode(v.b, depth + 1, leaves, all)
  if (typeof b === 'string') return b
  return { t: 'split', id: v.id, dir: v.dir, ratio: Math.min(0.88, Math.max(0.12, v.ratio)), a, b }
}

/** `known` (optional): the project ids that exist; a tab for any other project is rejected. */
export function validateWorkspace(input: unknown, known?: ReadonlySet<string>): Result {
  if (!isObj(input)) return fail('Not a workspace')
  const name = typeof input.name === 'string' ? input.name.trim() : ''
  if (!name) return fail('A name is required')
  if (name.length > 60 || CONTROL.test(name)) return fail('The name must be one line of at most 60 characters')
  if (typeof input.id !== 'string' || !/^[A-Za-z0-9-]{1,64}$/.test(input.id)) return fail('Invalid id')
  const savedAt = typeof input.savedAt === 'number' && Number.isFinite(input.savedAt) ? input.savedAt : 0

  if (!Array.isArray(input.tabs) || input.tabs.length > MAX_SAVED_TABS) return fail(`A workspace holds at most ${MAX_SAVED_TABS} tabs`)
  const tabs: SavedTab[] = []
  for (const t of input.tabs) {
    const r = readTab(t, known)
    if (typeof r === 'string') return fail(r)
    tabs.push(r)
  }

  const leaves: string[] = []
  const tree = readNode(input.tree, 0, leaves, new Set())
  if (typeof tree === 'string') return fail(tree)
  if (leaves.length > MAX_SAVED_PANES) return fail(`At most ${MAX_SAVED_PANES} panes`)

  if (!isObj(input.panes) || Object.keys(input.panes).length !== leaves.length) return fail('The panes do not match the layout')
  const panes: SavedWorkspace['panes'] = {}
  const used = new Set<number>()
  for (const id of leaves) {
    const p = (input.panes as Record<string, unknown>)[id]
    if (!isObj(p) || !Array.isArray(p.tabs)) return fail('The panes do not match the layout')
    const idx: number[] = []
    for (const n of p.tabs) {
      if (typeof n !== 'number' || !Number.isInteger(n) || n < 0 || n >= tabs.length || used.has(n)) return fail('A pane lists an invalid tab')
      used.add(n)
      idx.push(n)
    }
    if (p.active !== undefined && (typeof p.active !== 'number' || !idx.includes(p.active))) return fail('A pane shows a tab it does not hold')
    panes[id] = p.active === undefined ? { tabs: idx } : { tabs: idx, active: p.active }
  }
  if (typeof input.focus !== 'string' || !leaves.includes(input.focus)) return fail('The focused pane is not in the layout')

  const collapsed: Record<string, boolean> = {}
  if (input.collapsed !== undefined) {
    if (!isObj(input.collapsed) || Object.keys(input.collapsed).length > 200) return fail('Invalid sidebar state')
    for (const [k, v] of Object.entries(input.collapsed)) {
      if (k.length > 200 || typeof v !== 'boolean') return fail('Invalid sidebar state')
      if (v) collapsed[k] = true
    }
  }

  const out: SavedWorkspace = { id: input.id, name, savedAt, tabs, tree, panes, focus: input.focus, collapsed }
  if (input.sidebarW !== undefined) {
    if (typeof input.sidebarW !== 'number' || !Number.isFinite(input.sidebarW)) return fail('Invalid sidebar width')
    out.sidebarW = Math.min(640, Math.max(200, Math.round(input.sidebarW)))
  }
  if (input.appTheme !== undefined) {
    if (!isAppThemeId(input.appTheme)) return fail('Unknown theme')
    out.appTheme = input.appTheme
  }
  return { ok: true, value: out }
}

/** Reading config back: keep what validates, drop the rest, cap the count. */
export function sanitizeWorkspaces(raw: unknown): SavedWorkspace[] {
  if (!Array.isArray(raw)) return []
  const out: SavedWorkspace[] = []
  for (const w of raw) {
    const r = validateWorkspace(w)
    if (r.ok && !out.some((x) => x.id === r.value.id)) out.push(r.value)
    if (out.length >= MAX_WORKSPACES) break
  }
  return out
}

/** The last screens, from the renderer or the config: a screen that does not validate is dropped, the rest are kept. */
export function sanitizeLastSession(raw: unknown, known?: ReadonlySet<string>): LastSession {
  const input = isObj(raw) ? raw : {}
  const screens: LastSession['screens'] = {}
  for (const [key, screen] of Object.entries(isObj(input.screens) ? input.screens : {}).slice(0, MAX_WORKSPACES)) {
    if (!isObj(screen) || key.length > 100) continue
    const r = validateWorkspace({ ...screen, id: 'last', name: 'last' }, known)
    if (r.ok) screens[key] = r.value
  }
  return { screen: str(input.screen, 100) ?? '', screens }
}
