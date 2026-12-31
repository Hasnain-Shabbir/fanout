import type { ChatItem } from '@shared/chat'
import type { SavedTab, SessionLaunch } from '@shared/types'

export interface Term {
  id: string
  projectId: string
  worktreePath: string
  /** 'chat' tabs run Claude through the Agent SDK (ChatView), with no pty. 'diff' and 'reply' tabs have no pty: a read-only diff (ChangesView) / markdown view of the latest Claude reply (ReplyView). */
  kind: 'claude' | 'shell' | 'chat' | 'diff' | 'reply' | 'files' | 'gfiles'
  title: string
  /** Set for a Claude session started as a member of a group (its folder and role pointer were passed at launch). */
  groupId?: string
  /** Explicit launch (new/continue/resume). Undefined = plain worktree click (honors autoStartClaude). Used by Restart. */
  launch?: SessionLaunch
  /** Claude tabs: the conversation id this tab started under (`--session-id`) or resumed; lets a saved workspace resume it. Chat tabs: the conversation the view is in. */
  sessionId?: string
  /** Chat tabs opened from History: what was said before (memory only). */
  past?: ChatItem[]
  /** A reopened tab whose session has not started: what to start when it is first shown. Its id is a placeholder. */
  waiting?: SavedTab
  /** The project's account when this terminal started (absent = default login). */
  account?: string
  /** Claude tabs: one-off `--model` chosen when starting this tab (kept on Restart). */
  model?: string
}

/** A pending rename: the dialog shows `initial`, `save` gets the trimmed text (null = reset, only when not `required`). */
export interface RenameReq {
  title: string
  initial: string
  required: boolean
  placeholder?: string
  save: (v: string | null) => Promise<void>
}

export type SideView = 'projects' | 'explorer' | 'changes' | 'search'

export interface Sel {
  projectId: string
  path: string
}

/** What is being dragged onto a pane: an open tab/session, or a worktree (opens its Claude there). */
export type Drag = { kind: 'term'; id: string } | { kind: 'wt'; projectId: string; path: string }

export type Zone = 'center' | 'left' | 'right' | 'top' | 'bottom'
