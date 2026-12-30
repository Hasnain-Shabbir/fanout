import { describe, expect, it } from 'vitest'
import { createNormalizer } from './normalize'

const stream = (event: unknown) => ({ type: 'stream_event', event, parent_tool_use_id: null })
const assistant = (content: unknown[], id = 'm1') => ({ type: 'assistant', message: { id, content }, parent_tool_use_id: null })

describe('createNormalizer', () => {
  it('gives streamed text and the finished block the same id, also for several blocks of one message', () => {
    const n = createNormalizer('/w')
    n(stream({ type: 'message_start', message: { id: 'm1' } }))
    n(stream({ type: 'content_block_start', content_block: { type: 'text' } }))
    expect(n(stream({ type: 'content_block_delta', delta: { type: 'text_delta', text: 'a' } }))).toEqual([{ type: 'delta', id: 'm1:0', text: 'a' }])
    expect(n(assistant([{ type: 'text', text: 'a' }]))).toMatchObject([{ item: { id: 'm1:0' } }])
    n(stream({ type: 'content_block_start', content_block: { type: 'text' } }))
    n(stream({ type: 'content_block_delta', delta: { type: 'text_delta', text: 'b' } }))
    expect(n(assistant([{ type: 'text', text: 'b' }]))).toMatchObject([{ item: { id: 'm1:1' } }])
  })
  it('describes tools relative to the worktree and matches their results', () => {
    const n = createNormalizer('/w')
    expect(n(assistant([{ type: 'tool_use', id: 't1', name: 'Read', input: { file_path: '/w/src/a.ts' } }]))).toMatchObject([{ item: { kind: 'tool', summary: 'src/a.ts', status: 'running' } }])
    expect(n({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't1', content: [{ type: 'text', text: 'ok' }] }] } })).toEqual([{ type: 'toolResult', id: 't1', ok: true, output: 'ok' }])
  })
  it('ignores subagent traffic and unknown messages', () => {
    const n = createNormalizer('/w')
    expect(n({ ...assistant([{ type: 'text', text: 'x' }]), parent_tool_use_id: 't9' })).toEqual([])
    expect(n({ type: 'something_new' })).toEqual([])
    expect(n(null)).toEqual([])
  })
  it('reports a failed turn and goes idle', () => {
    expect(createNormalizer('/w')({ type: 'result', subtype: 'error_during_execution', errors: ['boom'] })).toMatchObject([{ item: { text: 'boom', error: true } }, { type: 'state', state: 'idle' }])
  })
})

describe('error results', () => {
  it('does not repeat an error the reply already showed, and says where to log in', () => {
    const n = createNormalizer('/w')
    n({ type: 'assistant', message: { id: 'm', content: [{ type: 'text', text: 'Not logged in · Please run /login' }] } })
    const out = n({ type: 'result', subtype: 'success', is_error: true, result: 'Not logged in · Please run /login' })
    expect(out.map((e) => (e.type === 'item' && e.item.kind === 'notice' ? e.item.text.slice(0, 9) : e.type))).toEqual(['To log in', 'state'])
  })
})

describe('command messages', () => {
  it('maps /clear, /compact and local command output', () => {
    const n = createNormalizer('/w')
    expect(n({ type: 'conversation_reset', trigger: 'clear' })).toEqual([{ type: 'reset' }])
    expect(n({ type: 'system', subtype: 'compact_boundary', compact_metadata: { pre_tokens: 1200 } })).toMatchObject([{ item: { kind: 'notice', text: 'Conversation compacted (it was 1,200 tokens).' } }])
    expect(n({ type: 'system', subtype: 'local_command_output', content: 'done', uuid: 'x' })).toMatchObject([{ item: { kind: 'assistant', id: 'local-x', text: 'done' } }])
  })
})

describe('turn state', () => {
  const state = (s: string) => ({ type: 'system', subtype: 'session_state_changed', state: s })
  const result = (extra: object = {}) => ({ type: 'result', subtype: 'success', ...extra })

  it('follows what the CLI reports, not the number of results', () => {
    const n = createNormalizer('/w')
    expect(n(state('running'))).toEqual([{ type: 'state', state: 'working' }])
    expect(n(state('requires_action'))).toEqual([{ type: 'state', state: 'working' }])
    expect(n(result({ queued_turn_count: 0 }))).toEqual([])
    expect(n(state('idle'))).toEqual([{ type: 'state', state: 'idle' }])
  })
  it('without those reports, stays working while messages are queued', () => {
    const n = createNormalizer('/w')
    expect(n(result({ queued_turn_count: 2 }))).toEqual([])
    expect(n(result({ queued_turn_count: 0 }))).toEqual([{ type: 'state', state: 'idle' }])
  })
  it('reports a stop as a stop, not as an error', () => {
    const out = createNormalizer('/w')({ type: 'result', subtype: 'error_during_execution', terminal_reason: 'aborted_tools', errors: ['[ede] internal'] })
    expect(out[0]).toMatchObject({ item: { kind: 'notice', text: 'Stopped.' } })
    expect(out[0]).not.toHaveProperty('item.error')
  })
  it('tracks subagents and leaves background shell commands out', () => {
    const n = createNormalizer('/w')
    const task = (subtype: string, extra: object) => n({ type: 'system', subtype, task_id: 'a', ...extra })
    expect(n({ type: 'system', subtype: 'task_started', task_id: 'sh', task_type: 'local_bash', description: 'dev server' })).toEqual([])
    expect(task('task_started', { task_type: 'local_agent', description: 'look around' })).toEqual([{ type: 'task', task: { id: 'a', label: 'look around' } }])
    expect(task('task_progress', { description: 'look around', last_tool_name: 'Read' })).toMatchObject([{ task: { lastTool: 'Read' } }])
    expect(task('task_notification', { status: 'completed' })).toEqual([{ type: 'taskDone', id: 'a' }])
  })
})
