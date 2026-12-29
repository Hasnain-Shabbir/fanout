import { describe, expect, it, vi } from 'vitest'
import type { ChatEvent } from '../../shared/chat'
import { ChatManager, type QueryFn } from './ChatManager'

const tick = () => new Promise((r) => setTimeout(r, 0))

/** Fake SDK: each user message asks permission for a command, then answers with what was decided. */
function fakeQuery(seen: { options?: any; decisions: any[] }): QueryFn {
  return (({ prompt, options }: any) => {
    seen.options = options
    const gen = (async function* () {
      for await (const _m of prompt) {
        const d = await options.canUseTool('Bash', { command: 'rm x' }, { signal: new AbortController().signal, suggestions: [{ type: 'addRules', destination: 'localSettings' }] })
        seen.decisions.push(d)
        yield { type: 'result', subtype: 'success' }
      }
    })()
    return Object.assign(gen, { interrupt: vi.fn(), setPermissionMode: vi.fn() })
  }) as unknown as QueryFn
}

async function setup() {
  const seen = { decisions: [] as any[], options: undefined as any }
  const events: ChatEvent[] = []
  const attention = vi.fn()
  const manager = new ChatManager(async () => fakeQuery(seen), (_id, e) => events.push(e), attention)
  const id = await manager.start({ projectId: 'p', cwd: '/w', binary: '/bin/claude', env: { CLAUDE_CONFIG_DIR: '/acct' } })
  const request = () => events.flatMap((e) => (e.type === 'request' ? [e.request] : [])).at(-1)!
  return { seen, events, attention, manager, id, request }
}

describe('ChatManager', () => {
  it('runs the given claude binary with the account environment and normal settings', async () => {
    const { seen } = await setup()
    expect(seen.options).toMatchObject({ pathToClaudeCodeExecutable: '/bin/claude', env: { CLAUDE_CONFIG_DIR: '/acct' }, permissionMode: 'default', settingSources: ['user', 'project', 'local'] })
  })
  it('waits for the user before a tool runs', async () => {
    const { seen, manager, id, request, attention } = await setup()
    manager.send(id, 'go')
    await tick()
    expect(seen.decisions).toEqual([])
    expect(request()).toMatchObject({ toolName: 'Bash', detail: { kind: 'text', text: 'rm x' }, canAlways: true })
    expect(attention).toHaveBeenCalledWith('p', '/w', 'needs-input')
    manager.answer(id, request().id, { behavior: 'deny' })
    await tick()
    expect(seen.decisions[0]).toMatchObject({ behavior: 'deny' })
  })
  it('keeps "allow for this session" out of settings files', async () => {
    const { seen, manager, id, request } = await setup()
    manager.send(id, 'go')
    await tick()
    manager.answer(id, request().id, { behavior: 'session' })
    await tick()
    expect(seen.decisions[0].updatedPermissions).toEqual([{ type: 'addRules', destination: 'session' }])
  })
  it('denies what is pending when the chat closes, and stays quiet afterwards', async () => {
    const { seen, events, manager, id } = await setup()
    manager.send(id, 'go')
    await tick()
    const before = events.length
    manager.close(id)
    await tick()
    expect(seen.decisions[0]).toMatchObject({ behavior: 'deny' })
    expect(events.length).toBe(before)
    expect(() => manager.send(id, 'again')).toThrow(/ended/)
  })
})
