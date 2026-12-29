/** The chat view's model, shared by main (which builds it from Agent SDK messages) and the renderer (which shows it). */

import type { ChatImage } from './chatImages'

export type ChatDetail = { kind: 'text'; text: string } | { kind: 'edit'; removed: string; added: string }

export type ChatItem =
  | { kind: 'user'; id: string; text: string; images?: ChatImage[] }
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
  /** "Allow for this session" is offered only when Claude suggests a rule for it. */
  canAlways: boolean
}

export interface ChatAnswer {
  behavior: 'allow' | 'session' | 'deny'
  /** For questions: question text -> chosen label(s). */
  answers?: Record<string, string>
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
  | { type: 'session'; sessionId: string; model: string }
  /** `/clear`: the conversation was discarded. */
  | { type: 'reset' }

export type ChatRunState = 'idle' | 'working' | 'ended'

export interface ChatState {
  items: ChatItem[]
  requests: ChatRequest[]
  state: ChatRunState
  sessionId?: string
  model?: string
}

export const EMPTY_CHAT: ChatState = { items: [], requests: [], state: 'idle' }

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
    case 'requestDone':
      return { ...s, requests: s.requests.filter((r) => r.id !== e.id) }
    case 'state':
      return { ...s, state: e.state, requests: e.state === 'ended' ? [] : s.requests }
    case 'reset':
      return { ...s, items: [{ kind: 'notice', id: 'cleared', text: 'Conversation cleared.' }], requests: [], sessionId: undefined }
    case 'session':
      return { ...s, sessionId: e.sessionId, model: e.model }
  }
}
