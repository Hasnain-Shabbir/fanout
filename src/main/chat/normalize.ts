import type { ChatEvent } from '../../shared/chat'
import { cap, describeTool } from './describe'

const MAX_OUTPUT = 8000

type Block = { type?: string; text?: string; id?: string; name?: string; input?: unknown; tool_use_id?: string; content?: unknown; is_error?: boolean }

const resultText = (content: unknown): string =>
  typeof content === 'string' ? content : Array.isArray(content) ? (content as Block[]).map((b) => (b?.type === 'text' ? (b.text ?? '') : `[${b?.type}]`)).join('\n') : ''

/**
 * Turns Agent SDK messages into chat events. Defensive: unknown types are ignored. Subagent traffic
 * (`parent_tool_use_id`) is left out; the Agent tool line stands for it.
 */
export function createNormalizer(cwd: string): (message: unknown) => ChatEvent[] {
  let messageId = ''
  // Text blocks are numbered per API message, separately for the stream and for the finished blocks:
  // the SDK may deliver one assistant message per block, so block indexes cannot be used.
  const streamed = new Map<string, number>()
  const finished = new Map<string, number>()
  const next = (m: Map<string, number>, id: string) => {
    const n = m.get(id) ?? 0
    m.set(id, n + 1)
    return n
  }
  let current = ''
  let notices = 0
  let lastText = ''
  // Once the CLI reports running/idle itself, that is the truth: one result can answer several messages,
  // and a background subagent can start a turn nobody sent.
  let reportsState = false
  const tasks = new Set<string>()

  return (message) => {
    const m = (message ?? {}) as Record<string, any>
    if (m.parent_tool_use_id) return []
    if (m.type === 'system' && m.subtype === 'init') return [{ type: 'session', sessionId: String(m.session_id), model: String(m.model ?? '') }]
    if (m.type === 'system' && m.subtype === 'session_state_changed') {
      reportsState = true
      return [{ type: 'state', state: m.state === 'idle' ? 'idle' : 'working' }]
    }
    if (m.type === 'command_lifecycle') {
      const state = m.state === 'queued' || m.state === 'started' || m.state === 'cancelled' ? m.state : null
      return state ? [{ type: 'delivery', id: String(m.command_uuid), state }] : []
    }
    if (m.type === 'system' && String(m.subtype).startsWith('task_')) {
      const id = String(m.task_id)
      // Background shell commands are tasks too, but they do not keep Claude busy.
      if (m.subtype === 'task_started' && (m.task_type === 'local_agent' || m.task_type === 'local_workflow') && !m.ambient) tasks.add(id)
      if (!tasks.has(id)) return []
      const over = m.subtype === 'task_notification' || ['completed', 'failed', 'killed'].includes(m.patch?.status)
      if (over) {
        tasks.delete(id)
        return [{ type: 'taskDone', id }]
      }
      if (m.subtype === 'task_updated') return []
      return [{ type: 'task', task: { id, label: cap(String(m.description ?? ''), 200), ...(m.last_tool_name ? { lastTool: String(m.last_tool_name) } : {}) } }]
    }
    if (m.type === 'conversation_reset') return [{ type: 'reset' }]
    if (m.type === 'system' && m.subtype === 'compact_boundary') {
      const before = Number(m.compact_metadata?.pre_tokens)
      return [{ type: 'item', item: { kind: 'notice', id: `notice-${notices++}`, text: before > 0 ? `Conversation compacted (it was ${before.toLocaleString('en-US')} tokens).` : 'Conversation compacted.' } }]
    }
    if (m.type === 'system' && m.subtype === 'local_command_output' && typeof m.content === 'string') return [{ type: 'item', item: { kind: 'assistant', id: `local-${String(m.uuid)}`, text: cap(m.content, MAX_OUTPUT) } }]
    if (m.type === 'stream_event') {
      const e = m.event
      if (e?.type === 'message_start') messageId = String(e.message?.id ?? '')
      if (e?.type === 'content_block_start' && e.content_block?.type === 'text') current = `${messageId}:${next(streamed, messageId)}`
      if (e?.type === 'content_block_delta' && e.delta?.type === 'text_delta') return [{ type: 'delta', id: current, text: String(e.delta.text) }]
      return []
    }
    if (m.type === 'assistant') {
      const id = String(m.message?.id ?? m.uuid ?? '')
      const out: ChatEvent[] = []
      for (const b of (m.message?.content ?? []) as Block[]) {
        if (b.type === 'text' && b.text) lastText = b.text
        if (b.type === 'text' && b.text) out.push({ type: 'item', item: { kind: 'assistant', id: `${id}:${next(finished, id)}`, text: b.text } })
        if (b.type === 'tool_use' && b.id && b.name !== 'AskUserQuestion') out.push({ type: 'item', item: { kind: 'tool', id: b.id, name: String(b.name), status: 'running', ...describeTool(String(b.name), b.input, cwd) } })
      }
      return out
    }
    if (m.type === 'user' && Array.isArray(m.message?.content)) {
      return (m.message.content as Block[])
        .filter((b) => b.type === 'tool_result' && b.tool_use_id)
        .map((b) => ({ type: 'toolResult', id: b.tool_use_id!, ok: b.is_error !== true, output: cap(resultText(b.content), MAX_OUTPUT) }))
    }
    if (m.type === 'result') {
      const out: ChatEvent[] = []
      if (String(m.terminal_reason).startsWith('aborted')) out.push({ type: 'item', item: { kind: 'notice', id: `notice-${notices++}`, text: 'Stopped.' } })
      else if (m.subtype !== 'success' || m.is_error) {
        const why = typeof m.result === 'string' && m.result ? m.result : Array.isArray(m.errors) && m.errors.length ? m.errors.join('\n') : String(m.subtype)
        // The CLI often says the same thing as a reply first (e.g. "Not logged in"): show it once.
        if (why !== lastText) out.push({ type: 'item', item: { kind: 'notice', id: `notice-${notices++}`, text: cap(why, MAX_OUTPUT), error: true } })
        if (why.includes('/login')) out.push({ type: 'item', item: { kind: 'notice', id: `notice-${notices++}`, text: 'To log in, start a Claude session in a terminal for this project and type /login there, then open a new chat.' } })
      }
      // Older CLIs only: a result ends the work unless more of the user's messages are waiting.
      if (!reportsState && !(m.queued_turn_count > 0)) out.push({ type: 'state', state: 'idle' })
      return out
    }
    return []
  }
}
