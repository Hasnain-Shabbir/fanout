import { describe, expect, it } from 'vitest'
import { HOOK_EVENTS, digest, hookCommand, hookState, isOurHandler, planInstall, planRemove, unifiedDiff } from './hooksConfig'

const SCRIPT = '/Users/me/Library/Application Support/wt-claude/hooks/wt-claude-hook.sh'
const ok = <T extends { ok: boolean }>(p: T) => {
  if (!p.ok) throw new Error('plan failed: ' + JSON.stringify(p))
  return p as Extract<T, { ok: true }>
}

describe('planInstall', () => {
  it('creates a valid settings file when there is none, with every event, as async command hooks', () => {
    const p = ok(planInstall(null, SCRIPT))
    expect(p.changed).toBe(true)
    const j = JSON.parse(p.after)
    expect(Object.keys(j.hooks).sort()).toEqual([...HOOK_EVENTS].sort())
    for (const ev of HOOK_EVENTS) {
      expect(j.hooks[ev]).toHaveLength(1)
      expect(j.hooks[ev][0].hooks[0]).toEqual({ type: 'command', command: hookCommand(SCRIPT, ev), async: true, timeout: 5 })
    }
    expect(p.after.endsWith('\n')).toBe(true)
  })

  it('quotes a script path with spaces and quotes (the command is shell form)', () => {
    expect(hookCommand("/a b/it's/wt-claude-hook.sh", 'Stop')).toBe(`'/a b/it'\\''s/wt-claude-hook.sh' Stop`)
  })

  it('preserves unrelated keys and existing hooks (merge, not overwrite)', () => {
    const existing = JSON.stringify({
      permissions: { allow: ['Bash(npm test)'] },
      env: { FOO: '1' },
      hooks: {
        Stop: [{ hooks: [{ type: 'command', command: 'echo mine' }] }],
        PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: './check.sh' }] }]
      }
    })
    const j = JSON.parse(ok(planInstall(existing, SCRIPT)).after)
    expect(j.permissions).toEqual({ allow: ['Bash(npm test)'] })
    expect(j.env).toEqual({ FOO: '1' })
    expect(j.hooks.PreToolUse).toEqual([{ matcher: 'Bash', hooks: [{ type: 'command', command: './check.sh' }] }])
    expect(j.hooks.Stop[0]).toEqual({ hooks: [{ type: 'command', command: 'echo mine' }] })
    expect(j.hooks.Stop).toHaveLength(2)
    expect(isOurHandler(j.hooks.Stop[1].hooks[0])).toBe(true)
  })

  it('is idempotent: installing twice changes nothing the second time and does not rewrite the file', () => {
    const first = ok(planInstall('{"theme":"dark"}', SCRIPT))
    const second = ok(planInstall(first.after, SCRIPT))
    expect(second.changed).toBe(false)
    expect(second.after).toBe(first.after)
    expect(second.diff).toBe('')
  })

  it('updates our entry in place when the script path moved, leaving other hooks alone', () => {
    const old = ok(planInstall('{"hooks":{"Stop":[{"hooks":[{"type":"command","command":"echo mine"}]}]}}', '/old/path/wt-claude-hook.sh')).after
    const moved = JSON.parse(ok(planInstall(old, SCRIPT)).after)
    const cmds = JSON.stringify(moved)
    expect(cmds).not.toContain('/old/path')
    expect(moved.hooks.Stop[0].hooks[0].command).toBe('echo mine')
    expect(moved.hooks.Stop).toHaveLength(2)
  })

  it('refuses (never overwrites) invalid JSON, non-objects and unexpected hooks shapes', () => {
    for (const bad of ['{"hooks": ', '[]', '"x"', '{"hooks": []}', '{"hooks": {"Stop": {}}}', '{"hooks": {"Stop": [5]}}']) {
      const p = planInstall(bad, SCRIPT)
      expect(p.ok, bad).toBe(false)
    }
  })

  it('a diff shows only added lines for a fresh install, with the exact command text', () => {
    const p = ok(planInstall(null, SCRIPT))
    const lines = p.diff.split('\n')
    expect(lines.every((l) => l.startsWith('+ ') || l.startsWith('  …'))).toBe(true)
    expect(p.diff).toContain(`"command": "${hookCommand(SCRIPT, 'Stop')}"`)
  })

  it('a diff on an existing file shows context and only our additions', () => {
    const existing = JSON.stringify({ a: 1, hooks: { Stop: [{ hooks: [{ type: 'command', command: 'echo mine' }] }] } }, null, 2) + '\n'
    const p = ok(planInstall(existing, SCRIPT))
    expect(p.diff).not.toMatch(/^- /m) // nothing of the user's is removed
    expect(p.diff).toContain('echo mine')
    expect(p.diff).toMatch(/^\+ .*wt-claude-hook\.sh/m)
  })
})

describe('planRemove', () => {
  it('removes only our entries, round-trips back to the original, and drops what it emptied', () => {
    const original = JSON.stringify({ model: 'x', hooks: { Stop: [{ hooks: [{ type: 'command', command: 'echo mine' }] }] } }, null, 2) + '\n'
    const installed = ok(planInstall(original, SCRIPT)).after
    const removed = ok(planRemove(installed))
    expect(removed.changed).toBe(true)
    expect(JSON.parse(removed.after)).toEqual(JSON.parse(original))
    expect(removed.diff).not.toMatch(/^\+ /m)
  })

  it('removes the whole hooks key when ours was all of it, and leaves other keys', () => {
    const installed = ok(planInstall('{"theme":"dark"}', SCRIPT)).after
    expect(JSON.parse(ok(planRemove(installed)).after)).toEqual({ theme: 'dark' })
  })

  it('keeps a group that mixes our handler with someone else\'s', () => {
    const mixed = JSON.stringify({ hooks: { Stop: [{ matcher: '*', hooks: [{ type: 'command', command: 'echo mine' }, { type: 'command', command: hookCommand(SCRIPT, 'Stop'), async: true }] }] } })
    const j = JSON.parse(ok(planRemove(mixed)).after)
    expect(j.hooks.Stop).toEqual([{ matcher: '*', hooks: [{ type: 'command', command: 'echo mine' }] }])
  })

  it('never touches a look-alike that is not our script', () => {
    const other = JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: 'command', command: '/usr/local/bin/notify-stop.sh Stop' }, { type: 'command', command: 'echo wt-claude-hook.sh Stop' }] }] } })
    const p = ok(planRemove(other))
    expect(p.changed).toBe(false)
  })

  it('nothing installed / no file: unchanged', () => {
    expect(ok(planRemove(null)).changed).toBe(false)
    expect(ok(planRemove('{"a":1}')).changed).toBe(false)
  })

  it('refuses invalid JSON', () => {
    expect(planRemove('{nope').ok).toBe(false)
  })
})

describe('hookState / digest / unifiedDiff', () => {
  it('reports none, partial, installed and invalid', () => {
    expect(hookState(null)).toBe('none')
    expect(hookState('{}')).toBe('none')
    expect(hookState(ok(planInstall(null, SCRIPT)).after)).toBe('installed')
    const j = JSON.parse(ok(planInstall(null, SCRIPT)).after)
    delete j.hooks.Stop
    expect(hookState(JSON.stringify(j))).toBe('partial')
    expect(hookState('{{')).toBe('invalid')
  })

  it('digest differs for different text and for a missing file vs an empty one', () => {
    expect(digest('a')).not.toBe(digest('b'))
    expect(digest(null)).not.toBe(digest(''))
    expect(digest('same')).toBe(digest('same'))
  })

  it('unifiedDiff: empty for equal texts, +/- lines otherwise, collapses far-away context', () => {
    expect(unifiedDiff('a\nb\n', 'a\nb\n')).toBe('')
    const a = Array.from({ length: 20 }, (_, i) => `l${i}`).join('\n') + '\n'
    const b = a.replace('l10', 'L10')
    const d = unifiedDiff(a, b, 2)
    expect(d).toContain('- l10')
    expect(d).toContain('+ L10')
    expect(d).toContain('  …')
    expect(d).not.toContain('l0')
  })
})
