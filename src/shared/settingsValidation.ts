import { validateAccountName, validateAccounts } from './accounts'
import { validateKeybindings, validateTerminalKeys } from './keybindings'
import { isAppThemeId } from './appThemes'
import { isThemeId } from './terminalThemes'
import { validateNotifySounds } from './notifications'
import { DEFAULT_SETTINGS, type Settings } from './types'

/**
 * Pure validation for settings and per-project fields. Shared by the renderer (inline errors) and
 * main (the authority: `settings:save` re-validates everything). Numbers are clamped, not rejected;
 * wrong types, bad editor commands and bad paths are rejected with a message.
 */

export const EDITOR_CMD_RE = /^[A-Za-z0-9._-]+$/

export const NUMBER_LIMITS = {
  scrollback: { min: 1000, max: 100000 },
  fontSize: { min: 8, max: 32 },
  statusQuietMs: { min: 1000, max: 30000 },
  statusMinWorkMs: { min: 0, max: 120000 },
  statusEchoMs: { min: 100, max: 2000 },
  lineHeightPct: { min: 100, max: 200 },
  letterSpacing: { min: 0, max: 4 },
  gitPollMs: { min: 5000, max: 300000 } // never faster than 5s (CLAUDE.md polling rule)
} as const

/** 0 turns the reading width off; any other value is clamped into this range. */
export const READING_WIDTH = { min: 60, max: 200 } as const
export const CONTRAST_RATIO = { min: 1, max: 21 } as const

const MAX_ARGS = 50
const MAX_ARG_LEN = 1000
export const MAX_POST_CREATE_LEN = 2000

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, Math.round(n)))
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/

export type FieldResult<T> = { ok: true; value: T } | { ok: false; error: string }

export function validateClaudeArgs(v: unknown): FieldResult<string[]> {
  if (!Array.isArray(v)) return { ok: false, error: 'Claude args must be a list of strings' }
  if (v.length > MAX_ARGS) return { ok: false, error: `At most ${MAX_ARGS} arguments` }
  const out: string[] = []
  for (const a of v) {
    if (typeof a !== 'string') return { ok: false, error: 'Every Claude argument must be a string' }
    if (a.length > MAX_ARG_LEN) return { ok: false, error: `An argument is longer than ${MAX_ARG_LEN} characters` }
    if (CONTROL.test(a)) return { ok: false, error: 'Arguments cannot contain control characters or newlines' }
    out.push(a)
  }
  return { ok: true, value: out }
}

export function validateEditorCmd(v: unknown): FieldResult<string> {
  if (typeof v !== 'string' || !EDITOR_CMD_RE.test(v)) return { ok: false, error: 'Editor command may only contain letters, digits, ".", "_" and "-" (e.g. code, code-insiders, cursor)' }
  return { ok: true, value: v }
}

/** Empty / null clears the setting (default sibling "<repo>-worktrees"). Otherwise an absolute path. */
export function validateBaseDir(v: unknown): FieldResult<string | undefined> {
  if (v === null || v === undefined) return { ok: true, value: undefined }
  if (typeof v !== 'string') return { ok: false, error: 'Worktree folder must be a path' }
  const t = v.trim()
  if (!t) return { ok: true, value: undefined }
  if (CONTROL.test(t)) return { ok: false, error: 'Worktree folder contains control characters' }
  if (!t.startsWith('/')) return { ok: false, error: 'Worktree folder must be an absolute path (starting with /)' }
  return { ok: true, value: t.length > 1 ? t.replace(/\/+$/, '') : t }
}

/**
 * One line, no control characters: what the create dialog shows is exactly what is typed into the
 * new worktree's shell. Empty / null clears it.
 */
export function validatePostCreateCommand(v: unknown): FieldResult<string | undefined> {
  if (v === null || v === undefined) return { ok: true, value: undefined }
  if (typeof v !== 'string') return { ok: false, error: 'Post-create command must be text' }
  const t = v.trim()
  if (!t) return { ok: true, value: undefined }
  if (t.length > MAX_POST_CREATE_LEN) return { ok: false, error: `Post-create command is longer than ${MAX_POST_CREATE_LEN} characters` }
  if (CONTROL.test(t)) return { ok: false, error: 'Post-create command must be a single line (no newlines or control characters). Chain steps with && or ;' }
  return { ok: true, value: t }
}

const FONT_FAMILY_RE = /^[A-Za-z0-9 ,"'._-]+$/

/** CSS font-family list: letters, digits, spaces, commas, quotes, dot, underscore, hyphen. Empty falls back to the default stack. */
export function validateFontFamily(v: unknown): FieldResult<string> {
  if (typeof v !== 'string') return { ok: false, error: 'Font must be text' }
  const t = v.trim()
  if (!t) return { ok: true, value: DEFAULT_SETTINGS.fontFamily }
  if (t.length > 200) return { ok: false, error: 'Font list is longer than 200 characters' }
  if (!FONT_FAMILY_RE.test(t)) return { ok: false, error: 'Use font names separated by commas (letters, digits, spaces, quotes only)' }
  return { ok: true, value: t }
}

export const MAX_LABEL_LEN = 60

/** Display names (project / worktree / session / tab). Single line, trimmed, <= 60 chars. Empty clears (unless `required`). */
export function validateLabel(v: unknown, required = false): FieldResult<string | undefined> {
  if (v === null || v === undefined) return required ? { ok: false, error: 'A name is required' } : { ok: true, value: undefined }
  if (typeof v !== 'string') return { ok: false, error: 'Name must be text' }
  const t = v.trim()
  if (!t) return required ? { ok: false, error: 'A name is required' } : { ok: true, value: undefined }
  if (t.length > MAX_LABEL_LEN) return { ok: false, error: `Name is longer than ${MAX_LABEL_LEN} characters` }
  if (CONTROL.test(t)) return { ok: false, error: 'Name must be a single line' }
  return { ok: true, value: t }
}

const BOOLEANS = ['autoStartClaude', 'reopenOnLaunch', 'notifyEnabled', 'stopAtLimit', 'updateCheck', 'cursorBlink', 'copyClean', 'markdownStyling', 'editorWordWrap', 'editorAutoSave'] as const
const NUMBERS = Object.keys(NUMBER_LIMITS) as (keyof typeof NUMBER_LIMITS)[]

/**
 * Applies `input` (partial, untrusted) over `base`. Unknown keys are ignored. Invalid values keep
 * the base value and are reported in `errors` (keyed by setting name); numbers are clamped.
 */
export function sanitizeSettings(input: unknown, base: Settings = DEFAULT_SETTINGS): { value: Settings; errors: Record<string, string> } {
  const value: Settings = { ...base, notifySounds: { ...base.notifySounds }, claudeArgs: [...base.claudeArgs], claudeAccounts: [...base.claudeAccounts], keybindings: { ...base.keybindings }, terminalKeys: { ...base.terminalKeys } }
  const errors: Record<string, string> = {}
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { value, errors: input === undefined ? {} : { _: 'Settings must be an object' } }
  const r = input as Record<string, unknown>

  for (const k of BOOLEANS) {
    if (!(k in r)) continue
    if (typeof r[k] === 'boolean') value[k] = r[k]
    else errors[k] = 'Must be on or off'
  }
  for (const k of NUMBERS) {
    if (!(k in r)) continue
    const n = r[k]
    if (typeof n === 'number' && Number.isFinite(n)) value[k] = clamp(n, NUMBER_LIMITS[k].min, NUMBER_LIMITS[k].max)
    else errors[k] = 'Must be a number'
  }
  if ('readingWidthCols' in r) {
    const n = r.readingWidthCols
    if (typeof n === 'number' && Number.isFinite(n)) value.readingWidthCols = n < 1 ? 0 : clamp(n, READING_WIDTH.min, READING_WIDTH.max)
    else errors.readingWidthCols = 'Must be a number (0 = off)'
  }
  if ('minimumContrastRatio' in r) {
    const n = r.minimumContrastRatio
    // One decimal is kept (4.5 is the useful value), so this is not the integer `clamp` above.
    if (typeof n === 'number' && Number.isFinite(n)) value.minimumContrastRatio = Math.min(CONTRAST_RATIO.max, Math.max(CONTRAST_RATIO.min, Math.round(n * 10) / 10))
    else errors.minimumContrastRatio = 'Must be a number (1 = off)'
  }
  if ('fontFamily' in r) {
    const v = validateFontFamily(r.fontFamily)
    if (v.ok) value.fontFamily = v.value
    else errors.fontFamily = v.error
  }
  if ('appTheme' in r) {
    if (isAppThemeId(r.appTheme)) value.appTheme = r.appTheme
    else errors.appTheme = 'Unknown theme'
  }
  if ('terminalTheme' in r) {
    if (isThemeId(r.terminalTheme)) value.terminalTheme = r.terminalTheme
    else errors.terminalTheme = 'Unknown theme'
  }
  if ('keybindings' in r) {
    const v = validateKeybindings(r.keybindings)
    if (v.ok) value.keybindings = v.value
    else errors.keybindings = v.error
  }
  if ('terminalKeys' in r) {
    const v = validateTerminalKeys(r.terminalKeys)
    if (v.ok) value.terminalKeys = v.value
    else errors.terminalKeys = v.error
  }
  if ('claudeArgs' in r) {
    const v = validateClaudeArgs(r.claudeArgs)
    if (v.ok) value.claudeArgs = v.value
    else errors.claudeArgs = v.error
  }
  if ('claudeAccounts' in r) {
    const v = validateAccounts(r.claudeAccounts)
    if (v.ok) value.claudeAccounts = v.value
    else errors.claudeAccounts = v.error
  }
  if ('defaultAccountName' in r) {
    const v = validateAccountName(r.defaultAccountName)
    if (v.ok) value.defaultAccountName = v.value
    else errors.defaultAccountName = v.error
  }
  if ('fileLinks' in r) {
    if (r.fileLinks === 'fanout' || r.fileLinks === 'editor') value.fileLinks = r.fileLinks
    else errors.fileLinks = 'Must be "fanout" or "editor"'
  }
  if ('notifySounds' in r) {
    const v = validateNotifySounds(r.notifySounds)
    if (v.ok) value.notifySounds = v.value
    else errors.notifySounds = v.error
  }
  if ('editorCmd' in r) {
    const v = validateEditorCmd(r.editorCmd)
    if (v.ok) value.editorCmd = v.value
    else errors.editorCmd = v.error
  }
  if ('worktreeBaseDir' in r) {
    const v = validateBaseDir(r.worktreeBaseDir)
    if (v.ok) {
      if (v.value === undefined) delete value.worktreeBaseDir
      else value.worktreeBaseDir = v.value
    } else errors.worktreeBaseDir = v.error
  }
  return { value, errors }
}
