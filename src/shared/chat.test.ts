import { describe, expect, it } from 'vitest'
import { EMPTY_CHAT, applyChatEvent, type ChatEvent } from './chat'

const run = (events: ChatEvent[]) => events.reduce(applyChatEvent, EMPTY_CHAT)

describe('applyChatEvent', () => {
  it('builds a reply from deltas and lets the final block replace it', () => {
    const s = run([
      { type: 'delta', id: 'm:0', text: 'Hel' },
      { type: 'delta', id: 'm:0', text: 'lo' },
      { type: 'item', item: { kind: 'assistant', id: 'm:0', text: 'Hello.' } }
    ])
    expect(s.items).toEqual([{ kind: 'assistant', id: 'm:0', text: 'Hello.' }])
  })
  it('attaches a result to its tool and ignores unknown ones', () => {
    const s = run([
      { type: 'item', item: { kind: 'tool', id: 't', name: 'Bash', summary: 'ls', status: 'running' } },
      { type: 'toolResult', id: 't', ok: false, output: 'nope' },
      { type: 'toolResult', id: 'zz', ok: true, output: '' }
    ])
    expect(s.items).toEqual([{ kind: 'tool', id: 't', name: 'Bash', summary: 'ls', status: 'error', output: 'nope' }])
  })
  it('empties the conversation on reset', () => {
    const s = run([{ type: 'item', item: { kind: 'user', id: 'u', text: '/clear' } }, { type: 'reset' }])
    expect(s.items.map((i) => i.kind)).toEqual(['notice'])
  })
  it('drops pending requests when the session ends', () => {
    const s = run([{ type: 'request', request: { id: 'r', toolName: 'Bash', summary: 'ls', always: undefined } }, { type: 'state', state: 'ended' }])
    expect(s.requests).toEqual([])
  })
})

describe('queued messages and stop', () => {
  const user: ChatEvent = { type: 'item', item: { kind: 'user', id: 'u', text: 'hi' } }
  const delivery = (state: 'queued' | 'started' | 'cancelled'): ChatEvent => ({ type: 'delivery', id: 'u', state })
  const pending = (events: ChatEvent[]) => (run([user, ...events]).items[0] as { pending?: string }).pending

  it('marks a waiting message until Claude takes it, and one that Stop dropped', () => {
    expect(pending([delivery('queued')])).toBe('queued')
    expect(pending([delivery('queued'), delivery('started')])).toBeUndefined()
    expect(pending([delivery('queued'), delivery('cancelled')])).toBe('cancelled')
    expect(pending([delivery('queued'), delivery('started'), delivery('cancelled')])).toBeUndefined()
  })
  it('leaves nothing running once idle', () => {
    const s = run([
      { type: 'item', item: { kind: 'tool', id: 't', name: 'Bash', summary: 'ls', status: 'running' } },
      { type: 'task', task: { id: 'a', label: 'x' } },
      { type: 'state', state: 'idle' }
    ])
    expect([(s.items[0] as { status: string }).status, s.tasks]).toEqual(['error', []])
  })
})
