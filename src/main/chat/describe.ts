import type { ChatDetail, ChatQuestion } from '../../shared/chat'

/** What the user reads before approving a tool. Generous cap: an approval must show the whole command in normal use. */
const MAX_DETAIL = 20_000
const MAX_SUMMARY = 200

const str = (v: unknown): string => (typeof v === 'string' ? v : '')
export const cap = (s: string, n = MAX_DETAIL): string => (s.length > n ? `${s.slice(0, n)}\n… (${s.length - n} more characters not shown)` : s)
const oneLine = (s: string): string => {
  const t = s.replace(/\s+/g, ' ').trim()
  return t.length > MAX_SUMMARY ? `${t.slice(0, MAX_SUMMARY - 1)}…` : t
}

export function describeTool(name: string, input: unknown, cwd: string): { summary: string; detail?: ChatDetail } {
  const i = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>
  const file = str(i.file_path) || str(i.notebook_path) || str(i.path)
  const rel = file.startsWith(`${cwd}/`) ? file.slice(cwd.length + 1) : file
  if (name === 'Bash') return { summary: oneLine(str(i.description) || str(i.command)), detail: { kind: 'text', text: cap(str(i.command)) } }
  if (name === 'Edit') return { summary: rel, detail: { kind: 'edit', removed: cap(str(i.old_string)), added: cap(str(i.new_string)) } }
  if (name === 'Write') return { summary: rel, detail: { kind: 'edit', removed: '', added: cap(str(i.content)) } }
  if (name === 'Read') return { summary: rel }
  if (name === 'ExitPlanMode') return { summary: 'Plan ready for review', detail: { kind: 'text', text: cap(str(i.plan)) } }
  if (name === 'Grep' || name === 'Glob') return { summary: oneLine(`${str(i.pattern)}${rel ? ` in ${rel}` : ''}`) }
  const main = str(i.description) || str(i.url) || str(i.query) || str(i.skill) || rel
  return { summary: oneLine(main), detail: { kind: 'text', text: cap(JSON.stringify(i, null, 2)) } }
}

export function questionsOf(input: unknown): ChatQuestion[] {
  const list = (input as { questions?: unknown })?.questions
  if (!Array.isArray(list)) return []
  return list.slice(0, 4).map((q: Record<string, unknown>) => ({
    question: str(q?.question),
    header: str(q?.header),
    multiSelect: q?.multiSelect === true,
    options: (Array.isArray(q?.options) ? (q.options as Record<string, unknown>[]) : []).map((o) => ({ label: str(o?.label), description: str(o?.description) }))
  }))
}
