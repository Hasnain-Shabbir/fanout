/** One worktree taking part in a group, with the role it plays ("Frontend", "Backend"). */
export interface GroupMember {
  projectId: string
  worktreePath: string
  role: string
}

/**
 * A group: one feature worked on in several repos at once. It owns a folder in the app's data dir (never in a repo) that
 * holds the shared memory (scope copy, brief, contract, ADRs). Claude sessions only ever get that folder.
 */
export interface Group {
  id: string
  name: string
  /** Folder name under <data>/groups/. */
  slug: string
  members: GroupMember[]
  /** Folder the scope is imported from. Read by the app only, never given to a session. */
  referenceDir?: string
  /** Files inside referenceDir (relative, posix) the import starts from. */
  scopeEntries?: string[]
  createdAt: number
}

/** A prompt for a group session. Never sent for the user: the renderer puts it in the session's input box. */
export interface GroupPromptResult {
  text: string
  /** The member the text is for. */
  target: GroupMember
}

export interface ScopeUnresolved {
  from: string
  raw: string
  reason: string
  severity: 'missed' | 'skipped'
}
export interface ScopeImportResult {
  importedAt: string
  entries: number
  slices: number
  /** Approximate tokens if every copied file were read (characters / 4). */
  tokens: number
  unresolved: ScopeUnresolved[]
  truncated: boolean
}
export interface ScopeStatusInfo {
  importedAt: string
  referenceName: string
  entries: string[]
  items: { file: string; kind: 'entry' | 'slice'; source: string; section?: string; lines?: [number, number]; tokens: number; state: 'same' | 'changed' | 'missing' }[]
  unresolved: ScopeUnresolved[]
  truncated: boolean
}
