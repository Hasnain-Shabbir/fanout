import { describe, expect, it, vi } from 'vitest'
import type { ChatEvent } from '../../shared/chat'
import { emptyAllow, mergeAllow, type ChatAllow } from '../../shared/chatAllow'
import { ChatManager, type QueryFn } from './ChatManager'

const tick = () => new Promise((r) => setTimeout(r, 0))

/** Fake SDK: each user message asks permission for a command, then answers with what was decided. */
function fakeQuery(seen: { options?: any; decisions: any[]; apply?: any }): QueryFn {
  return (({ prompt, options }: any) => {
    seen.options = options
    const gen = (async function* () {
      for await (const _m of prompt) {
        const d = await options.canUseTool('Bash', { command: 'rm x' }, { signal: new AbortController().signal, suggestions: [{ type: 'addRules', behavior: 'allow', destination: 'localSettings', rules: [{ toolName: 'Bash', ruleContent: 'rm *' }] }] })
        seen.decisions.push(d)
        yield { type: 'result', subtype: 'success' }
      }
    })()
    return Object.assign(gen, { interrupt: vi.fn(), setPermissionMode: vi.fn(), applyFlagSettings: (seen.apply ??= vi.fn()) })
  }) as unknown as QueryFn
}

function memoryFor(start = emptyAllow()) {
  let saved = start
  return { get: () => saved, add: (_p: string, a: ChatAllow) => (saved = mergeAllow(saved, a)) }
}

async function setup(memory = memoryFor()) {
  const seen = { decisions: [] as any[], options: undefined as any, apply: vi.fn() }
  const events: ChatEvent[] = []
  const attention = vi.fn()
  const manager = new ChatManager(async () => fakeQuery(seen), (_id, e) => events.push(e), attention, memory)
  const id = await manager.start({ projectId: 'p', cwd: '/w', binary: '/bin/claude', env: { CLAUDE_CONFIG_DIR: '/acct' } })
  const request = () => events.flatMap((e) => (e.type === 'request' ? [e.request] : [])).at(-1)!
  return { seen, events, attention, manager, id, request, memory }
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
    expect(request()).toMatchObject({ toolName: 'Bash', detail: { kind: 'text', text: 'rm x' }, always: 'Always allow rm …' })
    expect(attention).toHaveBeenCalledWith('p', '/w', 'needs-input')
    manager.answer(id, request().id, { behavior: 'deny' })
    await tick()
    expect(seen.decisions[0]).toMatchObject({ behavior: 'deny' })
  })
  it('saves "always allow", applies it to the running chat and writes no settings file', async () => {
    const { seen, manager, id, request, memory } = await setup()
    manager.send(id, 'go')
    await tick()
    await manager.answer(id, request().id, { behavior: 'always' })
    await tick()
    expect(memory.get()).toMatchObject({ rules: ['Bash(rm *)'], commands: ['rm x'] })
    expect(seen.apply).toHaveBeenCalledWith({ permissions: { allow: ['Bash(rm *)'], additionalDirectories: [] } })
    expect(seen.decisions[0]).toEqual({ behavior: 'allow', updatedInput: { command: 'rm x' } })
  })
  it('does not ask again for a saved command in a new chat', async () => {
    const { seen, events, manager, id } = await setup(memoryFor({ ...emptyAllow(), commands: ['rm x'] }))
    manager.send(id, 'go')
    await tick()
    expect(seen.decisions[0]).toMatchObject({ behavior: 'allow' })
    expect(events.some((e) => e.type === 'request')).toBe(false)
  })
  it('starts a new chat with saved rules and edits, and says which mode it is in', async () => {
    const { seen, events, manager, id } = await setup(memoryFor({ ...emptyAllow(), rules: ['WebSearch'], edits: true }))
    expect(seen.options.permissionMode).toBe('acceptEdits')
    expect(seen.apply).toHaveBeenCalledWith({ permissions: { allow: ['WebSearch'], additionalDirectories: [] } })
    manager.send(id, 'go')
    expect(events).toContainEqual({ type: 'mode', mode: 'acceptEdits' })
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

describe('ChatManager turn state', () => {
  /** Plays back scripted CLI messages and records what Stop asked for. */
  async function scripted() {
    const out: unknown[] = []
    let wake = () => {}
    const interrupt = vi.fn(async () => undefined)
    const stopTask = vi.fn(async () => undefined)
    const run = (() => {
      const gen = (async function* () {
        for (;;) {
          while (!out.length) await new Promise<void>((r) => (wake = r))
          yield out.shift()
        }
      })()
      return Object.assign(gen, { interrupt, stopTask })
    }) as unknown as QueryFn
    const events: ChatEvent[] = []
    const attention = vi.fn()
    const manager = new ChatManager(async () => run, (_id, e) => events.push(e), attention, memoryFor())
    const id = await manager.start({ projectId: 'p', cwd: '/w', binary: '/bin/claude', env: {} })
    const emit = async (...messages: unknown[]) => {
      out.push(...messages)
      wake()
      await tick()
    }
    const state = () => events.flatMap((e) => (e.type === 'state' ? [e.state] : [])).at(-1)
    return { manager, id, emit, state, attention, interrupt, stopTask }
  }
  const running = { type: 'system', subtype: 'session_state_changed', state: 'running' }
  const idle = { type: 'system', subtype: 'session_state_changed', state: 'idle' }

  it('goes idle when one reply answers several messages, and notifies once', async () => {
    const { manager, id, emit, state, attention } = await scripted()
    manager.send(id, 'one')
    manager.send(id, 'two')
    await emit(running, { type: 'result', subtype: 'success', queued_turn_count: 0 }, idle, idle)
    expect(state()).toBe('idle')
    expect(attention).toHaveBeenCalledTimes(1)
  })
  it('stops the turn, the queued messages and running subagents', async () => {
    const { manager, id, emit, interrupt, stopTask } = await scripted()
    manager.send(id, 'go')
    await emit(running, { type: 'system', subtype: 'task_started', task_id: 'a', task_type: 'local_agent', description: 'x' })
    await manager.interrupt(id)
    expect(interrupt).toHaveBeenCalledWith({ cancelQueued: true })
    expect(stopTask).toHaveBeenCalledWith('a')
  })
})
