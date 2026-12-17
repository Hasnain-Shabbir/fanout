import { describe, expect, it } from 'vitest'
import {
  StatusTracker,
  aggregate,
  classify,
  hasBell,
  matchesPrompt,
  needsInputCount,
  newActivity,
  nextCheckDelay,
  recordHook,
  hookStateFor,
  recordInput,
  recordOutput,
  recordResize,
  shouldNotify,
  stripAnsi,
  type StatusThresholds
} from './status'

const thr: StatusThresholds = { quietMs: 3000, minWorkMs: 5000, echoMs: 400 }
const META = { projectId: 'p', worktreePath: '/w', kind: 'claude' as const }

describe('stripAnsi / hasBell', () => {
  it('removes colours, cursor moves and OSC titles', () => {
    expect(stripAnsi('\x1b[1m\x1b[32mHello\x1b[0m\x1b]0;title\x07 world')).toBe('Hello world')
  })
  it('treats cursor-forward as a space so words stay separated', () => {
    expect(stripAnsi('Do\x1b[1Cyou')).toBe('Do you')
  })
  it('a BEL that terminates an OSC is not a bell; a bare BEL is', () => {
    expect(hasBell('\x1b]0;title\x07')).toBe(false)
    expect(hasBell('done\x07')).toBe(true)
    expect(hasBell('plain')).toBe(false)
  })
})

describe('matchesPrompt', () => {
  it.each([
    'Do you want to proceed?',
    'Do you want to make this edit to a.ts?',
    '❯ 1. Yes',
    'Continue? (y/n)',
    'Esc to cancel',
    'Do you trust the files in this folder?',
    'Enter to select · ↑/↓ to navigate · Esc to cancel',
    'Would you like to proceed?',
    'Ready to code?',
    '4. Chat about this',
    'Type something.'
  ])('matches %s', (t) => expect(matchesPrompt(t)).toBe(true))
  it.each(['> Try "fix lint errors"', '? for shortcuts', 'All done. Anything else?', 'I will navigate to the select menu later', ''])('ignores %j', (t) => expect(matchesPrompt(t)).toBe(false))
})

describe('classify', () => {
  it('is working while output is recent, then idle once quiet', () => {
    const a = newActivity('claude', 0)
    recordOutput(a, 'spinner', 1000, thr)
    expect(classify(a, 2000, thr)).toBe('working')
    expect(classify(a, 4001, thr)).toBe('idle')
  })
  it('flags needs-input when quiet after a permission prompt', () => {
    const a = newActivity('claude', 0)
    recordOutput(a, '\x1b[1mDo you want to proceed?\x1b[0m\n❯ 1. Yes', 1000, thr)
    expect(classify(a, 1500, thr)).toBe('working') // still inside the quiet window
    expect(classify(a, 4500, thr)).toBe('needs-input')
  })
  it('flags needs-input on a terminal bell, cleared by the next keystroke', () => {
    const a = newActivity('claude', 0)
    recordOutput(a, 'finished\x07', 1000, thr)
    expect(classify(a, 5000, thr)).toBe('needs-input')
    recordInput(a, 6000)
    expect(classify(a, 10000, thr)).toBe('idle')
  })
  it('a bell in the SAME millisecond as the keystroke that triggered it still counts (fast programs, fake claude)', () => {
    const a = newActivity('claude', 0)
    recordInput(a, 1000) // you press Enter...
    recordOutput(a, 'BELL\x07', 1000, thr) // ...and the program rings the bell in the same millisecond
    expect(classify(a, 5000, thr)).toBe('needs-input')
  })
  it('a keystroke after the bell, even in the same millisecond, still answers it', () => {
    const a = newActivity('claude', 0)
    recordOutput(a, 'BELL\x07', 1000, thr)
    recordInput(a, 1000)
    expect(classify(a, 5000, thr)).toBe('idle')
  })
  it('answering a prompt clears it (tail is dropped on input)', () => {
    const a = newActivity('claude', 0)
    recordOutput(a, 'Do you want to proceed?', 1000, thr)
    recordInput(a, 5000)
    expect(classify(a, 9000, thr)).toBe('idle')
  })
  it('echo of your own typing and resize redraws do not count as work', () => {
    const a = newActivity('claude', 0)
    recordOutput(a, 'x', 100, thr)
    recordInput(a, 10_000)
    recordOutput(a, 'typed', 10_100, thr) // echo
    expect(classify(a, 13_200, thr)).toBe('idle')
    recordResize(a, 20_000)
    recordOutput(a, 'redraw', 20_100, thr)
    expect(classify(a, 23_200, thr)).toBe('idle')
    recordOutput(a, 'still a redraw', 21_200, thr) // inside the 1.5 s resize window
    expect(classify(a, 24_300, thr)).toBe('idle')
    recordOutput(a, 'real work', 21_600, thr) // outside it
    expect(classify(a, 22_000, thr)).toBe('working')
  })
  it('a fresh terminal is idle until it prints visible text', () => {
    const a = newActivity('claude', 0)
    expect(classify(a, 0, thr)).toBe('idle')
    expect(nextCheckDelay(a, 0, thr)).toBeNull()
  })
  it.each([
    ['a title update', '\x1b]0;✳ Claude Code\x07'],
    ['cursor show/hide', '\x1b[?25l\x1b[?25h'],
    ['a bare redraw move', '\x1b[2K\x1b[1A\x1b[G\r\n'],
    ['forward moves only', '\x1b[3C\x1b[10C']
  ])('escape-only output (%s) is not work', (_name, chunk) => {
    const a = newActivity('claude', 0)
    for (let ms = 1000; ms <= 60_000; ms += 2000) recordOutput(a, chunk, ms, thr)
    expect(classify(a, 60_100, thr)).toBe('idle')
  })
  it('shell terminals never need input', () => {
    const a = newActivity('shell', 0)
    recordOutput(a, 'Do you want to proceed? (y/n)\x07', 1000, thr)
    expect(classify(a, 9000, thr)).toBe('idle')
  })
  it('exited wins', () => {
    const a = newActivity('claude', 0)
    a.exited = true
    expect(classify(a, 1, thr)).toBe('exited')
    expect(nextCheckDelay(a, 1, thr)).toBeNull()
  })
  it('is configurable: a shorter quiet window flips sooner', () => {
    const a = newActivity('claude', 0)
    recordOutput(a, 'x', 1000, thr)
    expect(classify(a, 2500, { ...thr, quietMs: 1000 })).toBe('idle')
  })
  it('bounds the retained tail', () => {
    const a = newActivity('claude', 0)
    recordOutput(a, 'a'.repeat(5000), 1, thr)
    expect(a.tail.length).toBeLessThanOrEqual(800)
  })
})

describe('nextCheckDelay', () => {
  it('is the remaining quiet time, and null when already settled', () => {
    const a = newActivity('claude', 0)
    recordOutput(a, 'x', 1000, thr)
    expect(nextCheckDelay(a, 2000, thr)).toBe(2025)
    expect(nextCheckDelay(a, 9000, thr)).toBeNull()
  })
})

describe('aggregate', () => {
  it('ranks needs-input > working > idle > exited', () => {
    expect(aggregate(['idle', 'working', 'exited'])).toBe('working')
    expect(aggregate(['idle', 'needs-input', 'working'])).toBe('needs-input')
    expect(aggregate(['exited', 'idle'])).toBe('idle')
    expect(aggregate(['exited'])).toBe('exited')
    expect(aggregate([])).toBeNull()
  })
})

describe('StatusTracker', () => {
  it('reports working -> idle with a "finished" notify only after you typed and it worked long enough', () => {
    const t = new StatusTracker()
    t.add('a', META, 0)
    t.input('a', 1000)
    t.output('a', 'spin', 1500, thr)
    expect(t.evaluate(1500, thr)[0]).toMatchObject({ from: 'idle', to: 'working' })
    for (let ms = 2000; ms <= 8000; ms += 500) t.output('a', 'spin', ms, thr)
    expect(t.evaluate(8000, thr)).toEqual([])
    const ch = t.evaluate(12_000, thr)
    expect(ch).toHaveLength(1)
    expect(ch[0]).toMatchObject({ from: 'working', to: 'idle', notify: 'finished' })
  })
  it('does not notify "finished" for startup output or short blips', () => {
    const t = new StatusTracker()
    t.add('a', META, 0)
    expect(t.evaluate(0, thr)).toEqual([]) // starts idle
    t.output('a', 'startup', 2000, thr)
    expect(t.evaluate(2000, thr)[0]).toMatchObject({ to: 'working' })
    expect(t.evaluate(6000, thr)[0]).toMatchObject({ to: 'idle', notify: undefined })
    t.input('a', 7000)
    t.output('a', 'blip', 7600, thr)
    expect(t.evaluate(7700, thr)[0]).toMatchObject({ to: 'working' })
    expect(t.evaluate(11_000, thr)[0]).toMatchObject({ to: 'idle', notify: undefined })
  })
  it('notifies needs-input and never for shell terminals', () => {
    const t = new StatusTracker()
    t.add('c', META, 0)
    t.add('s', { ...META, kind: 'shell' }, 0)
    t.output('c', 'Do you want to proceed?', 1000, thr)
    t.output('s', 'Do you want to proceed?', 1000, thr)
    const ch = t.evaluate(5000, thr)
    expect(ch.find((c) => c.id === 'c')).toMatchObject({ to: 'needs-input', notify: 'needs-input' })
    expect(ch.find((c) => c.id === 's')).toBeUndefined() // started idle, stays idle: no change, no notify
  })
  it('snapshot aggregates claude terminals per worktree and ignores shells', () => {
    const t = new StatusTracker()
    t.add('c1', META, 0)
    t.add('c2', META, 0)
    t.add('s', { ...META, worktreePath: '/other', kind: 'shell' }, 0)
    t.output('c2', 'Do you want to proceed?', 1000, thr)
    t.evaluate(5000, thr)
    const snap = t.snapshot()
    expect(snap.worktree).toEqual({ 'p::/w': 'needs-input' })
    expect(snap.pty).toMatchObject({ c1: 'idle', c2: 'needs-input', s: 'idle' })
    t.exit('c1')
    t.exit('c2')
    t.evaluate(5001, thr)
    expect(t.snapshot().worktree['p::/w']).toBe('exited')
    t.remove('c1')
    expect(t.has('c1')).toBe(false)
  })
  it('nextDelay is null when everything is settled (so the service can stop its timer)', () => {
    const t = new StatusTracker()
    t.add('a', META, 0)
    expect(t.nextDelay(0, thr)).toBeNull() // a fresh terminal is settled until it prints
    t.output('a', 'x', 1000, thr)
    expect(t.nextDelay(1000, thr)).not.toBeNull()
    t.evaluate(5000, thr)
    expect(t.nextDelay(5000, thr)).toBeNull()
  })
})

describe('shouldNotify / needsInputCount', () => {
  const base = { enabled: true, muted: false, windowFocused: true, activeKey: 'p::/a', key: 'p::/b' }
  it('notifies for a non-focused worktree', () => expect(shouldNotify(base)).toBe(true))
  it('skips the worktree you are looking at in a focused window', () => expect(shouldNotify({ ...base, key: 'p::/a' })).toBe(false))
  it('notifies for the active worktree when the window is not focused', () => expect(shouldNotify({ ...base, key: 'p::/a', windowFocused: false })).toBe(true))
  it('respects mute and the global toggle', () => {
    expect(shouldNotify({ ...base, muted: true })).toBe(false)
    expect(shouldNotify({ ...base, enabled: false })).toBe(false)
  })
  it('badge counts worktrees needing input, excluding muted projects', () => {
    const wt = { 'p1::/a': 'needs-input', 'p1::/b': 'working', 'p2::/c': 'needs-input', 'p3::/d': 'needs-input' } as const
    expect(needsInputCount({ ...wt }, new Set(['p3']))).toBe(2)
  })
})

describe('hook events vs heuristics (precedence)', () => {
  it('maps events to states; events without status information map to null', () => {
    expect(hookStateFor('UserPromptSubmit')).toBe('working')
    expect(hookStateFor('PermissionRequest')).toBe('needs-input')
    expect(hookStateFor('Stop')).toBe('idle')
    expect(hookStateFor('StopFailure')).toBe('idle')
    expect(hookStateFor('SessionStart')).toBe('idle')
    expect(hookStateFor('Notification', 'permission_prompt')).toBe('needs-input')
    expect(hookStateFor('Notification', 'elicitation_dialog')).toBe('needs-input')
    expect(hookStateFor('Notification', 'idle_prompt')).toBe('idle')
    expect(hookStateFor('Notification', 'auth_success')).toBeNull()
    expect(hookStateFor('Notification')).toBeNull()
    expect(hookStateFor('PreToolUse')).toBeNull()
  })

  it('without hook events the heuristics decide exactly as before (the default)', () => {
    const a = newActivity('claude', 0)
    expect(a.hook).toBeNull()
    recordOutput(a, 'x', 500, thr)
    expect(classify(a, 1000, thr)).toBe('working')
    expect(classify(a, 5000, thr)).toBe('idle')
  })

  it('a hook "needs input" wins immediately, even while the heuristics still say working', () => {
    const a = newActivity('claude', 0)
    recordOutput(a, 'spinner...', 900, thr) // streaming right now: heuristics = working
    expect(classify(a, 1000, thr)).toBe('working')
    expect(recordHook(a, 'PermissionRequest', undefined, 1000)).toBe(true)
    expect(classify(a, 1010, thr)).toBe('needs-input')
    expect(nextCheckDelay(a, 1010, thr)).toBeNull() // nothing can change without a new event/keystroke: timer stops
  })

  it('a hook "idle" (Stop) wins over output that still looks busy, and over a stale prompt-looking tail', () => {
    const a = newActivity('claude', 0)
    recordOutput(a, 'Do you want to proceed?', 100, thr)
    recordHook(a, 'Stop', undefined, 200)
    expect(classify(a, 250, thr)).toBe('idle')
    expect(classify(a, 9000, thr)).toBe('idle') // the heuristics alone would say needs-input here
    expect(nextCheckDelay(a, 250, thr)).toBeNull()
  })

  it('UserPromptSubmit counts as activity (no idle flicker before the spinner), then falls back to heuristics when quiet (Stop is not sent on interrupt)', () => {
    const a = newActivity('claude', 0)
    recordHook(a, 'Stop', undefined, 100)
    recordInput(a, 10_000)
    recordHook(a, 'UserPromptSubmit', undefined, 10_100)
    expect(classify(a, 10_200, thr)).toBe('working')
    expect(classify(a, 12_900, thr)).toBe('working')
    expect(nextCheckDelay(a, 10_200, thr)).toBeGreaterThan(0)
    expect(classify(a, 14_000, thr)).toBe('idle') // user pressed Esc: no Stop arrives; heuristics take over
    recordOutput(a, 'Do you want to proceed?', 13_500, thr)
    expect(classify(a, 17_000, thr)).toBe('needs-input') // heuristics still catch a prompt in that fallback
  })

  it('after a hook needs-input, your keystroke means you answered: working while output streams, heuristics when quiet', () => {
    const a = newActivity('claude', 0)
    recordHook(a, 'PermissionRequest', undefined, 1000)
    recordInput(a, 5000)
    recordOutput(a, 'Running tests', 5600, thr)
    expect(classify(a, 5700, thr)).toBe('working')
    expect(classify(a, 20_000, thr)).toBe('idle')
  })

  it('a later Stop replaces an earlier needs-input', () => {
    const a = newActivity('claude', 0)
    recordHook(a, 'Notification', 'permission_prompt', 1000)
    expect(classify(a, 1100, thr)).toBe('needs-input')
    recordHook(a, 'Stop', undefined, 2000)
    expect(classify(a, 2100, thr)).toBe('idle')
  })

  it('shell terminals ignore hook events entirely; exited always wins', () => {
    const sh = newActivity('shell', 0)
    expect(recordHook(sh, 'PermissionRequest', undefined, 10)).toBe(false)
    expect(sh.hook).toBeNull()
    const c = newActivity('claude', 0)
    recordHook(c, 'PermissionRequest', undefined, 10)
    c.exited = true
    expect(classify(c, 20, thr)).toBe('exited')
  })

  it('events with no status information are ignored', () => {
    const a = newActivity('claude', 0)
    expect(recordHook(a, 'Notification', 'auth_success', 5)).toBe(false)
    expect(a.hook).toBeNull()
  })

  it('tracker: flips status on events, reports hooked terminals, only claude terminals accept events, and notifies on needs-input at once', () => {
    const t = new StatusTracker()
    t.add('c', META, 0)
    t.add('s', { ...META, kind: 'shell' }, 0)
    t.evaluate(5000, thr) // settle: both idle by heuristics
    expect(t.snapshot().pty.c).toBe('idle')
    expect(t.snapshot().hooked).toEqual({})
    expect(t.hookEvent('s', 'PermissionRequest', undefined, 5100)).toBe(false)
    expect(t.hookEvent('nope', 'PermissionRequest', undefined, 5100)).toBe(false)
    expect(t.hookEvent('c', 'PermissionRequest', undefined, 5100)).toBe(true)
    const ch = t.evaluate(5100, thr)
    expect(ch).toHaveLength(1)
    expect(ch[0]).toMatchObject({ id: 'c', from: 'idle', to: 'needs-input', notify: 'needs-input' })
    expect(t.snapshot().hooked).toEqual({ c: true })
    expect(t.snapshot().worktree['p::/w']).toBe('needs-input')
    t.hookEvent('c', 'Stop', undefined, 6000)
    expect(t.evaluate(6000, thr)[0]).toMatchObject({ to: 'idle' })
    expect(t.meta('c')).toEqual(META)
  })

  it('tracker: a Stop after real work notifies "finished" exactly like the heuristic path', () => {
    const t = new StatusTracker()
    t.add('c', META, 0)
    t.input('c', 100)
    t.hookEvent('c', 'UserPromptSubmit', undefined, 200, )
    for (let now = 1000; now <= 9000; now += 1000) {
      t.output('c', 'spin', now, thr)
      t.evaluate(now, thr)
    }
    t.hookEvent('c', 'Stop', undefined, 9100)
    const ch = t.evaluate(9100, thr)
    expect(ch[0]).toMatchObject({ from: 'working', to: 'idle', notify: 'finished' })
  })
})
