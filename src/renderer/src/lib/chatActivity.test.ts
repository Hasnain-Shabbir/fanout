import { describe, expect, it } from 'vitest'
import { EMPTY_CHAT } from '../../../shared/chat'
import { chatActivity, elapsedLabel } from './chatActivity'

describe('chatActivity', () => {
  it('names the running tool, then waiting subagents, else plain work', () => {
    const tool = { kind: 'tool' as const, id: 't', name: 'Bash', summary: 'npm test', status: 'running' as const }
    const task = { id: 'a', label: 'look around' }
    expect(chatActivity({ ...EMPTY_CHAT, items: [tool], tasks: [task] })).toBe('Running Bash: npm test')
    expect(chatActivity({ ...EMPTY_CHAT, items: [{ ...tool, status: 'done' }], tasks: [task] })).toBe('Waiting for a subagent')
    expect(chatActivity(EMPTY_CHAT)).toBe('Claude is working')
  })
  it('formats the elapsed time', () => {
    expect([elapsedLabel(400), elapsedLabel(59_900), elapsedLabel(125_000)]).toEqual(['0s', '59s', '2m 5s'])
  })
})
