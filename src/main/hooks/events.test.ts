import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, chmodSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { EventStream, hookScript, parseEventLine } from './events'

const PTY = '0b2f1a3e-5c4d-4e6f-8a9b-1c2d3e4f5a6b'
const line = (o: Partial<Record<string, string>> = {}) =>
  ['wtc1', o.ts ?? '1766650000', o.event ?? 'Stop', o.pty ?? PTY, o.sid ?? 'abc-123', o.nt ?? '-', o.wt ?? '/Users/me/repo-worktrees/auth'].join('\t')

describe('parseEventLine', () => {
  it('parses a well-formed line', () => {
    expect(parseEventLine(line({ event: 'Notification', nt: 'permission_prompt' }))).toEqual({
      event: 'Notification',
      ptyId: PTY,
      sessionId: 'abc-123',
      notificationType: 'permission_prompt',
      worktree: '/Users/me/repo-worktrees/auth',
      ts: 1766650000
    })
  })
  it('missing session / notification type are "-" and come back undefined', () => {
    const e = parseEventLine(line({ sid: '-' }))!
    expect(e.sessionId).toBeUndefined()
    expect(e.notificationType).toBeUndefined()
  })
  it.each([
    ['empty', ''],
    ['not our format', 'hello world'],
    ['wrong version', line().replace('wtc1', 'wtc2')],
    ['too few fields', 'wtc1\t1766650000\tStop'],
    ['too many fields (a tab in the path)', line() + '\textra'],
    ['unknown event (cannot name arbitrary things)', line({ event: 'rm -rf' })],
    ['an event we do not subscribe to', line({ event: 'PreToolUse' })],
    ['non-uuid pty id', line({ pty: '../../etc/passwd' })],
    ['bad session id (shell metacharacters)', line({ sid: 'a;b' })],
    ['bad notification type', line({ nt: 'Permission Prompt' })],
    ['relative worktree', line({ wt: 'repo/auth' })],
    ['control char in worktree', line({ wt: '/a/\x1b[31mb' })],
    ['bad timestamp', line({ ts: 'yesterday' })],
    ['oversized', line({ wt: '/' + 'a'.repeat(5000) })]
  ])('rejects %s', (_n, l) => expect(parseEventLine(l)).toBeNull())
})

describe('EventStream', () => {
  it('splits chunks anywhere, keeps partial lines, skips garbage and counts it', () => {
    const s = new EventStream()
    const a = line({ event: 'UserPromptSubmit' })
    const b = line({ event: 'Stop' })
    const all = `${a}\nnot an event\n\n\u0000\u0001garbage\n${b}\n`
    const got = [] as string[]
    for (let i = 0; i < all.length; i += 7) got.push(...s.feed(all.slice(i, i + 7)).map((e) => e.event))
    expect(got).toEqual(['UserPromptSubmit', 'Stop'])
    expect(s.rejected).toBe(2)
  })
  it('a line without a newline yet is not emitted until completed', () => {
    const s = new EventStream()
    expect(s.feed(line())).toEqual([])
    expect(s.feed('\n')).toHaveLength(1)
  })
  it('an endless line cannot grow memory without bound and does not poison the next lines', () => {
    const s = new EventStream()
    expect(s.feed('x'.repeat(100_000))).toEqual([])
    expect(s.feed('y'.repeat(10) + '\n' + line() + '\n')).toHaveLength(1)
  })
  it('binary garbage never throws', () => {
    const s = new EventStream()
    expect(() => s.feed(String.fromCharCode(...Array.from({ length: 3000 }, (_, i) => i % 256)) + '\n')).not.toThrow()
  })
})

// The script itself, run for real with /bin/sh in a temp dir.
describe('hook script', () => {
  const root = mkdtempSync(join(tmpdir(), 'wt-hook-'))
  const dir = join(root, 'with space')
  mkdirSync(dir)
  const events = join(dir, 'events.log')
  const script = join(dir, 'wt-claude-hook.sh')
  writeFileSync(script, hookScript(events))
  chmodSync(script, 0o755)
  afterAll(() => rmSync(root, { recursive: true, force: true }))

  const run = (ev: string, stdin: string, env: Record<string, string> = { WT_CLAUDE_PTY: PTY, CLAUDE_PROJECT_DIR: '/Users/me/repo-worktrees/auth' }) =>
    execFileSync('/bin/sh', [script, ev], { input: stdin, env: { PATH: '/usr/bin:/bin', ...env }, encoding: 'utf8' })
  const lastEvent = () => parseEventLine(readFileSync(events, 'utf8').trim().split('\n').pop()!)

  it('writes one valid event line, prints nothing, exits 0', () => {
    const out = run('Stop', JSON.stringify({ session_id: 'sess-1', transcript_path: '/x/y.jsonl', cwd: '/c', hook_event_name: 'Stop', last_assistant_message: 'SECRET-ANSWER' }))
    expect(out).toBe('')
    expect(lastEvent()).toMatchObject({ event: 'Stop', ptyId: PTY, sessionId: 'sess-1', worktree: '/Users/me/repo-worktrees/auth' })
  })

  it('never writes prompt, message, transcript or tool content', () => {
    run('UserPromptSubmit', JSON.stringify({ session_id: 'sess-2', transcript_path: '/secret/transcript.jsonl', prompt: 'SECRET-PROMPT please fix' }))
    run('Notification', JSON.stringify({ session_id: 'sess-2', message: 'SECRET-MESSAGE', notification_type: 'permission_prompt' }))
    const text = readFileSync(events, 'utf8')
    expect(text).not.toMatch(/SECRET|transcript|please fix/)
  })

  it('pulls notification_type for Notification events only', () => {
    run('Notification', JSON.stringify({ session_id: 's3', message: 'hi', notification_type: 'idle_prompt' }))
    expect(lastEvent()).toMatchObject({ event: 'Notification', notificationType: 'idle_prompt' })
    run('Stop', JSON.stringify({ session_id: 's3', notification_type: 'permission_prompt' }))
    expect(lastEvent()!.notificationType).toBeUndefined()
  })

  it('prompt text cannot spoof the session id (extraction is anchored at the start of the document)', () => {
    run('UserPromptSubmit', JSON.stringify({ session_id: 'real-id', prompt: 'x "session_id":"evil" y' }))
    expect(lastEvent()!.sessionId).toBe('real-id')
    run('UserPromptSubmit', JSON.stringify({ prompt: 'x', note: '"session_id":"evil"' }).replace('{', '{ '))
    expect(lastEvent()!.sessionId).not.toBe('evil')
  })

  it('garbage or empty stdin still yields a valid event with no session id', () => {
    run('Stop', '\u0000\u0001 not json {{{')
    expect(lastEvent()).toMatchObject({ event: 'Stop', sessionId: undefined })
    run('Stop', '')
    expect(lastEvent()!.event).toBe('Stop')
  })

  it('is a no-op outside wt-claude terminals (no WT_CLAUDE_PTY) and without a project dir', () => {
    const before = readFileSync(events, 'utf8')
    run('Stop', '{}', { CLAUDE_PROJECT_DIR: '/x' })
    run('Stop', '{}', { WT_CLAUDE_PTY: PTY })
    expect(readFileSync(events, 'utf8')).toBe(before)
  })

  it('exits 0 even when the events file cannot be written', () => {
    const s2 = join(dir, 'bad.sh')
    writeFileSync(s2, hookScript('/nonexistent-dir/events.log'))
    expect(() => execFileSync('/bin/sh', [s2, 'Stop'], { input: '{}', env: { PATH: '/usr/bin:/bin', WT_CLAUDE_PTY: PTY, CLAUDE_PROJECT_DIR: '/x' } })).not.toThrow()
    expect(existsSync('/nonexistent-dir')).toBe(false)
  })

  it('contains no network or eval tooling', () => {
    expect(hookScript(events)).not.toMatch(/\b(curl|wget|nc|ncat|eval|ssh|python|node)\b/)
  })

  it('quotes an events path with a single quote safely', () => {
    const s3 = join(dir, 'q.sh')
    const evq = join(dir, "it's.log")
    writeFileSync(s3, hookScript(evq))
    execFileSync('/bin/sh', [s3, 'Stop'], { input: '{}', env: { PATH: '/usr/bin:/bin', WT_CLAUDE_PTY: PTY, CLAUDE_PROJECT_DIR: '/x' } })
    expect(parseEventLine(readFileSync(evq, 'utf8').trim())!.event).toBe('Stop')
  })
})
