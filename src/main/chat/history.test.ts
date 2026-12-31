import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { encodeProjectPath } from '../claude/sessions'
import { parseHistory, readHistory } from './history'

const PNG = 'iVBORw0KGgoAAAANSUhEUg=='
const line = (o: unknown) => JSON.stringify(o)
const user = (content: unknown, more: object = {}) => line({ type: 'user', message: { role: 'user', content }, ...more })
const assistant = (id: string, block: object) => line({ type: 'assistant', message: { id, content: [block] } })

describe('parseHistory', () => {
  it('rebuilds prompts, replies and tool calls with their results', () => {
    const items = parseHistory(
      [
        user([{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: PNG } }, { type: 'text', text: 'look' }], { origin: { kind: 'human' } }),
        assistant('m1', { type: 'text', text: 'Looking.' }),
        assistant('m1', { type: 'tool_use', id: 't1', name: 'Bash', input: { command: 'ls' } }),
        user([{ type: 'tool_result', tool_use_id: 't1', content: 'a.txt' }]),
        assistant('m2', { type: 'tool_use', id: 't2', name: 'Bash', input: { command: 'sleep 9' } })
      ],
      '/w'
    )
    expect(items).toMatchObject([
      { kind: 'user', text: 'look', images: [{ mediaType: 'image/png', data: PNG }] },
      { kind: 'assistant', text: 'Looking.' },
      { kind: 'tool', id: 't1', status: 'done', output: 'a.txt' },
      { kind: 'tool', id: 't2', status: 'error' }
    ])
  })

  it('shows queued messages, commands, compaction and stops', () => {
    const items = parseHistory(
      [
        line({ type: 'attachment', attachment: { type: 'queued_command', commandMode: 'prompt', prompt: 'also this', origin: { kind: 'human' } } }),
        line({ type: 'system', subtype: 'compact_boundary' }),
        user('<command-name>/compact</command-name>\n<command-message>compact</command-message>\n<command-args></command-args>'),
        user([{ type: 'text', text: '[Request interrupted by user]' }])
      ],
      '/w'
    )
    expect(items.map((i) => (i.kind === 'tool' ? i.name : i.text))).toEqual(['also this', 'Conversation compacted.', '/compact', 'Stopped.'])
  })

  it('leaves out what Claude Code wrote itself, subagents and junk', () => {
    const items = parseHistory(
      [
        user('summary of before', { isCompactSummary: true }),
        user('caveat', { isMeta: true }),
        user('<local-command-stdout>done</local-command-stdout>'),
        user('subagent prompt', { isSidechain: true }),
        line({ type: 'attachment', attachment: { type: 'queued_command', commandMode: 'task-notification', prompt: '<task>' } }),
        'not json',
        'null',
        user('<div> is what I typed', { origin: { kind: 'human' } })
      ],
      '/w'
    )
    expect(items).toMatchObject([{ kind: 'user', text: '<div> is what I typed' }])
  })
})

describe('readHistory', () => {
  const made: string[] = []
  afterAll(() => Promise.all(made.map((d) => rm(d, { recursive: true, force: true }))))
  const id = '11111111-2222-4333-8444-555555555555'
  const session = async (lines: string[]) => {
    const base = await mkdtemp(join(tmpdir(), 'history-'))
    made.push(base)
    await mkdir(join(base, encodeProjectPath('/w/one')))
    await writeFile(join(base, encodeProjectPath('/w/one'), `${id}.jsonl`), lines.join('\n') + '\n')
    return base
  }

  it('says when earlier messages are left out', async () => {
    const base = await session(Array.from({ length: 405 }, (_, i) => user(`message ${i}`)))
    const items = await readHistory('/w/one', base, id)
    expect(items).toHaveLength(401)
    expect(items[0]).toMatchObject({ kind: 'notice' })
    expect(items.at(-1)).toMatchObject({ text: 'message 404' })
  })

  it('refuses a session that is not there', async () => {
    await expect(readHistory('/w/other', await session([user('hi')]), id)).rejects.toThrow('could not be read')
  })
})
