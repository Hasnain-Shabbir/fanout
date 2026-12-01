import { mkdirSync, mkdtempSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildClaudeCommand, shQuote } from './command'
import { candidateDirNames, clearSessionCache, countMessages, encodeProjectPath, isSessionId, latestReply, listSessions, NO_PROMPT_TITLE, parseHead, parseLatestReply, parseLatestUsage, windowFor, truncateTitle, UNREADABLE_TITLE } from './sessions'

// Fixtures only: these tests never touch the real ~/.claude/projects.
const WT = '/Users/me/projects/app-worktrees/auth'
const ID1 = '11111111-1111-4111-8111-111111111111'
const ID2 = '22222222-2222-4222-8222-222222222222'
const ID3 = '33333333-3333-4333-8333-333333333333'
const ID4 = '44444444-4444-4444-8444-444444444444'

const user = (text: unknown, extra: object = {}) => JSON.stringify({ type: 'user', cwd: WT, sessionId: ID1, message: { role: 'user', content: text }, ...extra })
const assistant = (text: string) => JSON.stringify({ type: 'assistant', cwd: WT, message: { role: 'assistant', content: [{ type: 'text', text }] } })
const toolResult = () => JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'x', content: 'ok' }] } })

let base: string
beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), 'wt-sessions-'))
  clearSessionCache()
})
afterEach(() => rmSync(base, { recursive: true, force: true }))

function put(dirName: string, id: string, lines: string[] | string, mtimeSec?: number): string {
  const dir = join(base, dirName)
  mkdirSync(dir, { recursive: true })
  const f = join(dir, `${id}.jsonl`)
  writeFileSync(f, typeof lines === 'string' ? lines : lines.join('\n') + '\n')
  if (mtimeSec) utimesSync(f, mtimeSec, mtimeSec)
  return f
}

describe('path encoding', () => {
  it('replaces every non-alphanumeric char with "-" (verified against real dir names)', () => {
    expect(encodeProjectPath('/Users/hasnain/projects/learning/claude-terminal')).toBe('-Users-hasnain-projects-learning-claude-terminal')
    expect(encodeProjectPath('/Users/hasnain/.t3/worktrees/function-rx')).toBe('-Users-hasnain--t3-worktrees-function-rx')
    expect(encodeProjectPath('/private/var/folders/_9/2pbt/T/x')).toBe('-private-var-folders--9-2pbt-T-x')
    expect(encodeProjectPath('/a/functionRX-api')).toBe('-a-functionRX-api') // case preserved
  })
  it('also offers the narrower spec variants, deduped, verified rule first', () => {
    expect(candidateDirNames('/a/b')).toEqual(['-a-b'])
    expect(candidateDirNames('/a/b.c_d')).toEqual(['-a-b-c-d', '-a-b-c_d', '-a-b.c_d'])
  })
  it('validates session ids as UUID-like', () => {
    expect(isSessionId(ID1)).toBe(true)
    expect(isSessionId('ABCDEF12-1111-4111-8111-111111111111')).toBe(true)
    for (const bad of ['', 'abc', `${ID1};rm -rf /`, `${ID1}\n`, '../' + ID1, "' || id '", `${ID1} --dangerously-skip-permissions`, 42, null]) expect(isSessionId(bad)).toBe(false)
  })
})

describe('parseHead', () => {
  it('uses the first real user prompt, skipping meta/noise and non-JSON lines', () => {
    const h = parseHead([
      '{"type":"summary","summary":"x"}',
      'not json at all',
      user('<local-command-caveat>Caveat</local-command-caveat>'),
      user('meta stuff', { isMeta: true }),
      user('<command-name>/clear</command-name>'),
      user([{ type: 'text', text: '  Add   a login\nform please  ' }]),
      user('second prompt')
    ])
    expect(h).toEqual({ title: 'Add a login form please', cwd: WT, parsed: true })
  })
  it('truncates long titles', () => {
    expect(truncateTitle('x'.repeat(200))).toHaveLength(80)
    expect(truncateTitle('x'.repeat(200)).endsWith('…')).toBe(true)
  })
  it('reports parsed=false when nothing is JSON, and tolerates odd shapes', () => {
    expect(parseHead(['garbage', '{{{']).parsed).toBe(false)
    expect(parseHead(['null', '42', '"s"', '{"type":"user","message":null}', '{"type":"user","message":{"content":{"a":1}}}']).title).toBeNull()
  })
})

describe('countMessages', () => {
  it('counts user + assistant entries, not tool results or other entry types', async () => {
    const f = put('d', ID1, [user('a'), assistant('b'), toolResult(), '{"type":"summary"}', user('c'), 'garbage'])
    expect(await countMessages(f)).toBe(3)
  })
  it('handles a final line without a trailing newline and an empty file', async () => {
    expect(await countMessages(put('d', ID1, user('a') + '\n' + assistant('b')))).toBe(2)
    expect(await countMessages(put('d', ID2, ''))).toBe(0)
  })
  it('streams across chunk boundaries and huge lines without mis-counting', async () => {
    const huge = user('y'.repeat(3 * 1024 * 1024)) // 3 MB single line, far above the chunk size
    const lines: string[] = []
    for (let i = 0; i < 3000; i++) lines.push(i % 2 ? assistant(`m${i}`) : user(`m${i}`))
    lines.splice(1500, 0, huge)
    const f = put('d', ID3, lines)
    expect(await countMessages(f)).toBe(3001)
  })
})

describe('listSessions', () => {
  it('lists sessions newest first with title, mtime and message count', async () => {
    const dir = encodeProjectPath(WT)
    put(dir, ID1, [user('Older prompt'), assistant('r')], 1_700_000_000)
    put(dir, ID2, [user('Newer prompt'), assistant('r'), user('more'), assistant('r2')], 1_700_100_000)
    const s = await listSessions(WT, { baseDir: base })
    expect(s.map((x) => [x.id, x.title, x.messageCount, x.updatedAt])).toEqual([
      [ID2, 'Newer prompt', 4, 1_700_100_000_000],
      [ID1, 'Older prompt', 2, 1_700_000_000_000]
    ])
  })
  it('finds sessions under the narrower encodings too', async () => {
    const wt = '/Users/me/.t3/wt_a'
    put(wt.replace(/[/.]/g, '-'), ID1, [JSON.stringify({ type: 'user', cwd: wt, message: { role: 'user', content: 'dot-only encoding' } })])
    expect((await listSessions(wt, { baseDir: base })).map((x) => x.title)).toEqual(['dot-only encoding'])
  })
  it('ignores other worktrees, non-uuid files, symlinks and a missing dir', async () => {
    const dir = encodeProjectPath(WT)
    put(dir, ID1, [user('mine')])
    put(dir, 'agent-abc123', [user('subagent')])
    put(encodeProjectPath(WT + '-other'), ID2, [user('other worktree')])
    const outside = put('elsewhere', ID3, [user('outside via symlink')])
    symlinkSync(outside, join(base, dir, `${ID3}.jsonl`))
    expect((await listSessions(WT, { baseDir: base })).map((x) => x.title)).toEqual(['mine'])
    expect(await listSessions('/no/such/worktree', { baseDir: base })).toEqual([])
    expect(await listSessions(WT, { baseDir: join(base, 'does-not-exist') })).toEqual([])
  })
  it('drops sessions whose recorded cwd is a different real path with the same encoding', async () => {
    const a = '/x/b-c'
    const b = '/x/b/c' // both encode to -x-b-c
    put(encodeProjectPath(a), ID1, [JSON.stringify({ type: 'user', cwd: a, message: { role: 'user', content: 'for a' } })])
    put(encodeProjectPath(a), ID2, [JSON.stringify({ type: 'user', cwd: b, message: { role: 'user', content: 'for b' } })])
    expect((await listSessions(a, { baseDir: base })).map((x) => x.title)).toEqual(['for a'])
    expect((await listSessions(b, { baseDir: base })).map((x) => x.title)).toEqual(['for b'])
  })
  it('treats /private/var and /var as the same place', async () => {
    const wt = '/var/folders/x/wt'
    put(encodeProjectPath(wt), ID1, [JSON.stringify({ type: 'user', cwd: '/private' + wt, message: { role: 'user', content: 'ok' } })])
    expect(await listSessions(wt, { baseDir: base })).toHaveLength(1)
  })
  it('shows "(unreadable session)" for garbage and never throws', async () => {
    const dir = encodeProjectPath(WT)
    put(dir, ID1, 'this is not json\n{{{{ nope\n\u0000\u0001binary')
    put(dir, ID2, [user('fine')])
    const s = await listSessions(WT, { baseDir: base })
    expect(s.find((x) => x.id === ID1)).toMatchObject({ title: UNREADABLE_TITLE, unreadable: true })
    expect(s.find((x) => x.id === ID2)).toMatchObject({ title: 'fine', unreadable: false })
  })
  it('shows "(no prompt)" when entries exist but no user text, and hides empty files', async () => {
    const dir = encodeProjectPath(WT)
    put(dir, ID1, [assistant('hi')])
    put(dir, ID2, '')
    put(dir, ID3, ['{"type":"summary","summary":"s"}'])
    const s = await listSessions(WT, { baseDir: base })
    expect(s.map((x) => [x.id, x.title])).toEqual([[ID1, NO_PROMPT_TITLE]])
  })
  it('survives a 3 MB first line (title unavailable, still listed) and large files', async () => {
    const dir = encodeProjectPath(WT)
    put(dir, ID1, [user('z'.repeat(3 * 1024 * 1024)), assistant('r'), user('after')])
    const s = await listSessions(WT, { baseDir: base })
    expect(s).toHaveLength(1)
    expect(s[0].messageCount).toBe(3)
    expect(s[0].title).toBe(NO_PROMPT_TITLE) // first line exceeds the head cap; documented limitation
  })
  it('caches by mtime+size and refreshes when the file changes', async () => {
    const dir = encodeProjectPath(WT)
    const f = put(dir, ID1, [user('one')], 1_700_000_000)
    expect((await listSessions(WT, { baseDir: base }))[0].messageCount).toBe(1)
    writeFileSync(f, [user('one'), assistant('two')].join('\n') + '\n')
    utimesSync(f, 1_700_000_500, 1_700_000_500)
    expect((await listSessions(WT, { baseDir: base }))[0].messageCount).toBe(2)
  })
  it('respects the limit (newest files only)', async () => {
    const dir = encodeProjectPath(WT)
    put(dir, ID1, [user('old')], 1_700_000_000)
    put(dir, ID2, [user('mid')], 1_700_000_100)
    put(dir, ID3, [user('new')], 1_700_000_200)
    put(dir, ID4, [user('newest')], 1_700_000_300)
    expect((await listSessions(WT, { baseDir: base, limit: 2 })).map((x) => x.title)).toEqual(['newest', 'new'])
  })
})

describe('buildClaudeCommand', () => {
  it('execs claude with quoted settings args and the session args', () => {
    expect(buildClaudeCommand([])).toBe("exec 'claude'\r".replace("'claude'", 'claude'))
    expect(buildClaudeCommand(['--model', 'opus'])).toBe("exec claude '--model' 'opus'\r")
    expect(buildClaudeCommand(['--model', 'opus'], { mode: 'continue' })).toBe("exec claude '--model' 'opus' '--continue'\r")
    expect(buildClaudeCommand([], { mode: 'resume', id: ID1 })).toBe(`exec claude '--resume' '${ID1}'\r`)
  })
  it('group args come after the settings args, are quoted, and never include a stray positional prompt', () => {
    const g = ['--add-dir', '/d/it\'s', '--append-system-prompt', 'You are "FE" $(x)']
    expect(buildClaudeCommand(['--model', 'opus'], { mode: 'new' }, g)).toBe(`exec claude '--model' 'opus' '--add-dir' '/d/it'\\''s' '--append-system-prompt' 'You are "FE" $(x)'\r`)
    expect(buildClaudeCommand([], { mode: 'resume', id: ID1 }, ['--add-dir', '/d'])).toBe(`exec claude '--add-dir' '/d' '--resume' '${ID1}'\r`)
  })
  it('quotes hostile settings args and rejects an invalid session id', () => {
    expect(shQuote("it's $(x)")).toBe(`'it'\\''s $(x)'`)
    expect(buildClaudeCommand(["a'; rm -rf ~; '"])).toBe(`exec claude 'a'\\''; rm -rf ~; '\\'''\r`)
    expect(() => buildClaudeCommand([], { mode: 'resume', id: `${ID1}; touch /tmp/pwn` })).toThrow('Invalid session id')
    expect(() => buildClaudeCommand([], { mode: 'resume', id: '' })).toThrow()
  })
})

describe('latest reply', () => {
  it('joins the assistant text since the last real prompt, skipping tool results and noise', () => {
    const r = parseLatestReply([user('old question'), assistant('old answer'), user('Write the PR description'), assistant('## Title\n\nFirst part'), toolResult(), assistant('- one\n- two')])
    expect(r).toEqual({ text: '## Title\n\nFirst part\n\n- one\n- two', prompt: 'Write the PR description', complete: true })
  })
  it('ignores sidechain entries and bad lines, and returns null with no assistant text', () => {
    expect(parseLatestReply(['not json', user('hi')])).toBeNull()
    const side = JSON.stringify({ type: 'assistant', isSidechain: true, message: { content: [{ type: 'text', text: 'subagent' }] } })
    expect(parseLatestReply([user('hi'), side, 'garbage', assistant('real')])?.text).toBe('real')
  })
  it('marks the reply incomplete when no prompt is in the lines we read', () => {
    expect(parseLatestReply([assistant('tail only')])).toMatchObject({ text: 'tail only', complete: false })
  })
  it('reads the newest session of a worktree from disk and is null when there is none', async () => {
    expect(await latestReply(WT, base)).toBeNull()
    put(encodeProjectPath(WT), ID1, [user('first'), assistant('older reply')], 1000)
    put(encodeProjectPath(WT), ID2, [user('second'), assistant('newest reply')], 2000)
    const r = await latestReply(WT, base)
    expect(r).toMatchObject({ sessionId: ID2, text: 'newest reply', prompt: 'second', truncated: false })
  })
})

describe('parseLatestUsage', () => {
  const a = (usage: unknown, extra: object = {}) => JSON.stringify({ type: 'assistant', message: { model: 'claude-sonnet-5-5', usage, content: [{ type: 'text', text: 'SECRET' }] }, ...extra })
  it('sums input, cache and output of the newest assistant message', () => {
    const r = parseLatestUsage([a({ input_tokens: 9, cache_read_input_tokens: 1 }), a({ input_tokens: 2, cache_read_input_tokens: 113380, cache_creation_input_tokens: 1788, output_tokens: 1005 })])
    expect(r).toMatchObject({ contextTokens: 116175, inputTokens: 2, cacheReadTokens: 113380, windowTokens: 200_000, model: 'claude-sonnet-5-5' })
    expect(JSON.stringify(r)).not.toContain('SECRET')
  })
  it('skips sidechains, synthetic and unusable lines', () => {
    expect(parseLatestUsage(['junk', a({ input_tokens: 5 }, { isSidechain: true }), JSON.stringify({ type: 'assistant', message: { model: '<synthetic>', usage: { input_tokens: 5 } } }), a({ input_tokens: 0 })])).toBeNull()
    expect(parseLatestUsage([a({ input_tokens: -4, output_tokens: 'x' })])).toBeNull()
  })
  it('assumes a 1M window once context is past 200k', () => {
    expect(windowFor(150_000)).toBe(200_000)
    expect(windowFor(250_000)).toBe(1_000_000)
  })
})
