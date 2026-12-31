import type { AppThemeId } from '@shared/appThemes'
import { decodeSend, encodeSend } from '@shared/keybindings'
import type { TerminalThemeId } from '@shared/terminalThemes'
import type { NotifySounds } from '@shared/notifications'
import type { Settings } from '@shared/types'

export type Draft = Record<keyof Settings, string> & { claudeArgs: string; autoStartClaude: string; reopenOnLaunch: string; notifyEnabled: string; updateCheck: string; stopAtLimit: string; cursorBlink: string; copyClean: string; editorWordWrap: string; editorAutoSave: string; appTheme: string; terminalTheme: string; keybindings: string; terminalKeys: string }

export const toDraft = (s: Settings): Draft => ({
  autoStartClaude: String(s.autoStartClaude),
  reopenOnLaunch: String(s.reopenOnLaunch),
  claudeArgs: s.claudeArgs.join('\n'),
  claudeAccounts: s.claudeAccounts.map((a) => `${a.name} = ${a.configDir}`).join('\n'),
  defaultAccountName: s.defaultAccountName,
  editorCmd: s.editorCmd,
  worktreeBaseDir: s.worktreeBaseDir ?? '',
  scrollback: String(s.scrollback),
  fontSize: String(s.fontSize),
  cursorBlink: String(s.cursorBlink),
  copyClean: String(s.copyClean),
  fontFamily: s.fontFamily,
  lineHeightPct: String(s.lineHeightPct),
  letterSpacing: String(s.letterSpacing),
  appTheme: s.appTheme,
  terminalTheme: s.terminalTheme,
  readingWidthCols: String(s.readingWidthCols),
  minimumContrastRatio: String(s.minimumContrastRatio),
  markdownStyling: String(s.markdownStyling),
  editorWordWrap: String(s.editorWordWrap),
  editorAutoSave: String(s.editorAutoSave),
  keybindings: JSON.stringify(s.keybindings),
  terminalKeys: Object.entries(s.terminalKeys).map(([k, v]) => `${k} = ${encodeSend(v)}`).join('\n'),
  statusQuietMs: String(s.statusQuietMs),
  statusMinWorkMs: String(s.statusMinWorkMs),
  statusEchoMs: String(s.statusEchoMs),
  notifyEnabled: String(s.notifyEnabled),
  notifySounds: JSON.stringify(s.notifySounds),
  fileLinks: s.fileLinks,
  updateCheck: String(s.updateCheck),
  stopAtLimit: String(s.stopAtLimit),
  gitPollMs: String(s.gitPollMs)
})

export const parseJsonObject = (s: string): Record<string, string> => {
  try {
    const v: unknown = JSON.parse(s)
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, string>) : {}
  } catch {
    return {}
  }
}

/** "Combo = text" lines. A line that cannot be read is kept as-is (empty text) so the validator names it instead of dropping it silently. */
export const parseKeyLines = (s: string): Record<string, string> => {
  const out: Record<string, string> = {}
  for (const line of s.split('\n')) {
    const t = line.trim()
    if (!t) continue
    const i = t.indexOf('=')
    if (i < 0) out[t] = ''
    else out[t.slice(0, i).trim()] = decodeSend(t.slice(i + 1).trim())
  }
  return out
}

export const num = (x: string) => (x.trim() === '' ? NaN : Number(x))

export const fromDraft = (d: Draft) => ({
  autoStartClaude: d.autoStartClaude === 'true',
  reopenOnLaunch: d.reopenOnLaunch === 'true',
  claudeArgs: d.claudeArgs.split('\n').map((l) => l.trim()).filter(Boolean),
  claudeAccounts: d.claudeAccounts.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
    const i = l.indexOf('=')
    return { name: l.slice(0, Math.max(i, 0)).trim(), configDir: l.slice(i + 1).trim() }
  }),
  defaultAccountName: d.defaultAccountName,
  editorCmd: d.editorCmd.trim(),
  worktreeBaseDir: d.worktreeBaseDir.trim(),
  scrollback: num(d.scrollback),
  fontSize: num(d.fontSize),
  cursorBlink: d.cursorBlink === 'true',
  copyClean: d.copyClean === 'true',
  fontFamily: d.fontFamily,
  lineHeightPct: num(d.lineHeightPct),
  letterSpacing: num(d.letterSpacing),
  readingWidthCols: num(d.readingWidthCols),
  minimumContrastRatio: num(d.minimumContrastRatio),
  markdownStyling: d.markdownStyling === 'true',
  editorWordWrap: d.editorWordWrap === 'true',
  editorAutoSave: d.editorAutoSave === 'true',
  keybindings: parseJsonObject(d.keybindings),
  terminalKeys: parseKeyLines(d.terminalKeys),
  appTheme: d.appTheme as AppThemeId,
  terminalTheme: d.terminalTheme as TerminalThemeId, // validated for real by sanitizeSettings (here and in main)
  statusQuietMs: num(d.statusQuietMs),
  statusMinWorkMs: num(d.statusMinWorkMs),
  statusEchoMs: num(d.statusEchoMs),
  notifySounds: parseJsonObject(d.notifySounds) as unknown as NotifySounds, // validated for real by sanitizeSettings
  fileLinks: d.fileLinks as Settings['fileLinks'],
  notifyEnabled: d.notifyEnabled === 'true',
  updateCheck: d.updateCheck === 'true',
  stopAtLimit: d.stopAtLimit === 'true',
  gitPollMs: num(d.gitPollMs)
})
