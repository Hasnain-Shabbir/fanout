import { EMPTY_CHAT, applyChatEvent, type ChatEvent, type ChatItem, type ChatState } from '../../shared/chat'
import { validateImages, type ChatImage } from '../../shared/chatImages'
import { isNoise, sessionLines, userText } from '../claude/sessions'
import { createNormalizer } from './normalize'

const MAX_BYTES = 8 * 1024 * 1024
const MAX_ITEMS = 400

type Entry = Record<string, any>

function imagesOf(content: unknown): ChatImage[] {
  if (!Array.isArray(content)) return []
  return content.flatMap((b) => {
    if (b?.type !== 'image') return []
    try {
      return validateImages([{ mediaType: b.source?.media_type, data: b.source?.data }])
    } catch {
      return []
    }
  })
}

/** What the person typed, or null for the entries Claude Code writes under the "user" name. */
function typed(content: unknown, human: boolean): { text: string; images?: ChatImage[] } | null {
  const images = imagesOf(content)
  let text = userText(content).trim()
  const command = /^<command-name>([^<]*)<\/command-name>/.exec(text)
  if (command) text = `${command[1]} ${/<command-args>([\s\S]*?)<\/command-args>/.exec(text)?.[1] ?? ''}`.trim()
  else if (!human && isNoise(text)) text = ''
  return text || images.length ? { text, ...(images.length ? { images } : {}) } : null
}

/**
 * Pure: the conversation as the chat view shows it, from the lines of a session file (oldest first).
 * The format is not a public contract: anything unknown is skipped. Verified against Claude Code 2.1.
 */
export function parseHistory(lines: string[], cwd: string): ChatItem[] {
  const normalize = createNormalizer(cwd)
  let state: ChatState = EMPTY_CHAT
  let n = 0
  const apply = (e: ChatEvent) => void (state = applyChatEvent(state, e))
  // Ids must not collide with those of the live chat that continues this list.
  const notice = (text: string) => apply({ type: 'item', item: { kind: 'notice', id: `past-${n++}`, text } })
  const user = (content: unknown, human: boolean) => {
    const said = typed(content, human)
    if (said) apply({ type: 'item', item: { kind: 'user', id: `past-${n++}`, ...said } })
  }
  for (const line of lines) {
    let e: Entry
    try {
      e = JSON.parse(line)
    } catch {
      continue
    }
    if (!e || typeof e !== 'object' || e.isSidechain === true || e.isMeta === true || e.isCompactSummary === true) continue
    const content = e.message?.content
    if (e.type === 'system' && e.subtype === 'compact_boundary') notice('Conversation compacted.')
    // A message sent while Claude was working.
    else if (e.type === 'attachment' && e.attachment?.type === 'queued_command' && e.attachment.commandMode === 'prompt') user(e.attachment.prompt, e.attachment.origin?.kind === 'human')
    else if (e.type === 'assistant') normalize({ type: 'assistant', message: e.message }).forEach(apply)
    else if (e.type === 'user') {
      if (Array.isArray(content) && content.some((b) => b?.type === 'tool_result')) normalize({ type: 'user', message: e.message }).forEach(apply)
      else if (userText(content).startsWith('[Request interrupted')) notice('Stopped.')
      else user(content, e.origin?.kind === 'human')
    }
  }
  apply({ type: 'state', state: 'idle' }) // a call with no result never finished
  return state.items
}

/** The newest part of a past session, for display only. Nothing is stored or logged. */
export async function readHistory(cwd: string, baseDir: string, sessionId: string): Promise<ChatItem[]> {
  const read = await sessionLines(cwd, baseDir, sessionId, MAX_BYTES)
  if (!read) throw new Error('That session could not be read')
  const items = parseHistory(read.lines, cwd)
  if (!read.truncated && items.length <= MAX_ITEMS) return items
  return [{ kind: 'notice', id: 'past-earlier', text: 'Earlier messages are not shown here. Claude still has them.' }, ...items.slice(-MAX_ITEMS)]
}
