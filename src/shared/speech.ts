export type SpeechEvent =
  | { type: 'ready' }
  /** Everything heard so far, not only what is new. */
  | { type: 'text'; text: string }
  | { type: 'done' }
  | { type: 'error'; message: string }

export const MAX_SPEECH_CHARS = 20_000

/** One line of the speech helper's output; anything else is ignored. */
export function parseSpeechLine(line: string): SpeechEvent | { type: 'ok' } | null {
  let v: { type?: unknown; text?: unknown; message?: unknown }
  try {
    v = JSON.parse(line)
  } catch {
    return null
  }
  if (v?.type === 'ok' || v?.type === 'ready' || v?.type === 'done') return { type: v.type }
  if (v?.type === 'text' && typeof v.text === 'string') return { type: 'text', text: v.text.slice(0, MAX_SPEECH_CHARS) }
  if (v?.type === 'error' && typeof v.message === 'string') return { type: 'error', message: v.message.slice(0, 500) }
  return null
}

/** The draft while dictating: what was typed before, then what was heard. */
export function withDictation(before: string, heard: string): string {
  if (!heard) return before
  return !before || /\s$/.test(before) ? before + heard : `${before} ${heard}`
}
