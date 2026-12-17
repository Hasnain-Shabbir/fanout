/** Status hooks installer (M4b): preview and apply results shared by main and the renderer. Re-exported from types.ts. */

export type HooksMode = 'install' | 'remove'

/** One worktree's `.claude/settings.local.json`: what would change if the user confirms. */
export interface HooksPreviewItem {
  path: string // worktree path from git's list
  label: string
  isMain: boolean
  settingsFile: string
  state: 'none' | 'partial' | 'installed' | 'invalid'
  changed: boolean
  diff: string
  summary: string
  /** Digest of the file content the diff was computed from; main refuses to write if the file changed since. */
  digest: string
  error?: string
  /** install only: false = a newly created settings file would show up as untracked in `git status`. null = unknown. */
  gitIgnored: boolean | null
}

export interface HooksPreview {
  mode: HooksMode
  scriptPath: string
  scriptText: string
  eventsPath: string
  events: string[]
  items: HooksPreviewItem[]
}

export interface HooksApplyResult {
  written: string[]
  unchanged: string[]
  errors: { path: string; error: string }[]
}
