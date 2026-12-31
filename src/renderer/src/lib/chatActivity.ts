import type { ChatState } from '../../../shared/chat'

/** What Claude is doing right now, for the line under the conversation. Pure. */
export function chatActivity(s: ChatState): string {
  const tool = [...s.items].reverse().find((i) => i.kind === 'tool' && i.status === 'running')
  if (tool?.kind === 'tool') return tool.summary ? `Running ${tool.name}: ${tool.summary}` : `Running ${tool.name}`
  if (s.tasks.length) return s.tasks.length === 1 ? 'Waiting for a subagent' : `Waiting for ${s.tasks.length} subagents`
  return 'Claude is working'
}

export function elapsedLabel(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`
}
