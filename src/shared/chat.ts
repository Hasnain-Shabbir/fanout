/** The chat view's model, shared by main (which builds it from Agent SDK messages) and the renderer (which shows it). */

import type { ChatImage } from './chatImages'

export type ChatDetail = { kind: 'text'; text: string } | { kind: 'edit'; removed: string; added: string }

export type ChatItem =
  /** `pending`: waiting for Claude to take it, or dropped by Stop before it did. */
  | { kind: 'user'; id: string; text: string; images?: ChatImage[]; pending?: 'queued' | 'cancelled' }
  | { kind: 'assistant'; id: string; text: string }
  | { kind: 'tool'; id: string; name: string; summary: string; detail?: ChatDetail; status: 'running' | 'done' | 'error'; output?: string }
  | { kind: 'notice'; id: string; text: string; error?: boolean }

/** What the composer's `/` menu offers, as this session reports it. */
export interface ChatMenu {
  commands: { name: string; description: string; argumentHint: string }[]
  models: { value: string; label: string; description: string }[]
}

export interface ChatQuestion {
  question: string
  header: string
  multiSelect: boolean
  options: { label: string; description: string }[]
}

/** Something Claude is waiting on: permission to run a tool, or an answer to its questions. */
export interface ChatRequest {
  id: string
  toolName: string
  summary: string
  detail?: ChatDetail
  questions?: ChatQuestion[]
  /** The words of the "Always allow" button; absent when there is nothing to remember. */
  always?: string
}

export interface ChatAnswer {
  behavior: 'allow' | 'always' | 'deny'
  /** For questions: question text -> chosen label(s). */
  answers?: Record<string, string>
}

/** A past session reopened as a chat: the new chat's id and what was said before. */
export interface ChatResumed {
  id: string
  items: ChatItem[]
}

export type ChatMode = 'default' | 'acceptEdits' | 'plan'
export const CHAT_MODES: ChatMode[] = ['default', 'acceptEdits', 'plan']
export const MAX_PROMPT_CHARS = 100_000

export type ChatEvent =
  | { type: 'item'; item: ChatItem }
  | { type: 'delta'; id: string; text: string }
  | { type: 'toolResult'; id: string; ok: boolean; output: string }
  | { type: 'request'; request: ChatRequest }
  | { type: 'requestDone'; id: string }
  | { type: 'state'; state: ChatRunState }
  /** What Claude Code reports about one sent message. */
  | { type: 'delivery'; id: string; state: 'queued' | 'started' | 'cancelled' }
  | { type: 'task'; task: ChatTask }
  | { type: 'taskDone'; id: string }
  | { type: 'session'; sessionId: string; model: string }
  /** Fanout changed the permission mode (a saved "all file edits"). */
  | { type: 'mode'; mode: ChatMode }
  /** `/clear`: the conversation was discarded. */
  | { type: 'reset' }

export type ChatRunState = 'idle' | 'working' | 'ended'

/** A subagent or workflow that is still running, possibly in the background. */
export interface ChatTask {
  id: string
  label: string
  lastTool?: string
}

export interface ChatState {
  items: ChatItem[]
  requests: ChatRequest[]
  state: ChatRunState
  tasks: ChatTask[]
  sessionId?: string
  model?: string
}

export const EMPTY_CHAT: ChatState = { items: [], requests: [], state: 'idle', tasks: [] }

function upsert(items: ChatItem[], item: ChatItem): ChatItem[] {
  const i = items.findIndex((x) => x.id === item.id)
  if (i < 0) return [...items, item]
  const next = items.slice()
  next[i] = item
  return next
}

export function applyChatEvent(s: ChatState, e: ChatEvent): ChatState {
  switch (e.type) {
    case 'item':
      return { ...s, items: upsert(s.items, e.item) }
    case 'delta': {
      const i = s.items.findIndex((x) => x.id === e.id)
      const prev = s.items[i]
      if (!prev || prev.kind !== 'assistant') return { ...s, items: upsert(s.items, { kind: 'assistant', id: e.id, text: e.text }) }
      return { ...s, items: upsert(s.items, { ...prev, text: prev.text + e.text }) }
    }
    case 'toolResult': {
      const prev = s.items.find((x) => x.id === e.id)
      if (!prev || prev.kind !== 'tool') return s
      return { ...s, items: upsert(s.items, { ...prev, status: e.ok ? 'done' : 'error', output: e.output }) }
    }
    case 'request':
      return { ...s, requests: [...s.requests.filter((r) => r.id !== e.request.id), e.request] }
    case 'mode':
      return s
    case 'requestDone':
      return { ...s, requests: s.requests.filter((r) => r.id !== e.id) }
    case 'state': {
      if (e.state === 'working') return { ...s, state: e.state }
      // Nothing can still be running once the session is idle or gone.
      const items = s.items.map((i): ChatItem => (i.kind === 'tool' && i.status === 'running' ? { ...i, status: 'error' } : i))
      return { ...s, state: e.state, items, tasks: [], requests: e.state === 'ended' ? [] : s.requests }
    }
    case 'delivery': {
      const prev = s.items.find((x) => x.id === e.id)
      if (!prev || prev.kind !== 'user') return s
      // A message that Claude had already taken is also reported "cancelled" when its turn is stopped.
      const pending = e.state === 'queued' ? 'queued' : e.state === 'cancelled' && prev.pending === 'queued' ? 'cancelled' : undefined
      return { ...s, items: upsert(s.items, { ...prev, pending }) }
    }
    case 'task': {
      const prev = s.tasks.find((t) => t.id === e.task.id)
      return { ...s, tasks: prev ? s.tasks.map((t) => (t === prev ? { ...prev, ...e.task } : t)) : [...s.tasks, e.task] }
    }
    case 'taskDone':
      return { ...s, tasks: s.tasks.filter((t) => t.id !== e.id) }
    case 'reset':
      return { ...s, items: [{ kind: 'notice', id: 'cleared', text: 'Conversation cleared.' }], requests: [], tasks: [], sessionId: undefined }
    case 'session':
      return { ...s, sessionId: e.sessionId, model: e.model }
  }
}
