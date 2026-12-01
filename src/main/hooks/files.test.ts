import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { planInstall, planRemove } from '../../shared/hooksConfig'
import { EventsWatcher, ensureHookScript, hookPaths, readSettingsFile, writeSettingsFile } from './files'

const root = mkdtempSync(join(tmpdir(), 'wt-hookfiles-'))
afterAll(() => rmSync(root, { recursive: true, force: true }))
const mk = (name: string) => {
  const d = join(root, name)
  mkdirSync(d, { recursive: true })
  return d
}
const PTY = '0b2f1a3e-5c4d-4e6f-8a9b-1c2d3e4f5a6b'
const ev = (e = 'Stop') => `wtc1\t1766650000\t${e}\t${PTY}\tsess\t-\t/w/auth\n`

describe('script + settings files', () => {
  it('writes the script executable under the data dir and refreshes it when its text changes', () => {
    const data = mk('data1')
    const p = hookPaths(data)
    ensureHookScript(p)
    expect(p.script.startsWith(data)).toBe(true)
    expect(statSync(p.script).mode & 0o111).toBeGreaterThan(0)
    writeFileSync(p.script, '#!/bin/sh\necho tampered\n')
    ensureHookScript(p)
    expect(readFileSync(p.script, 'utf8')).toContain('wt-claude')
  })

  it('creates .claude/settings.local.json atomically (no temp files left), merging with an existing file and removing again', () => {
    const wt = mk('wt1')
    expect(readSettingsFile(wt)).toBeNull()
    const script = '/data/hooks/wt-claude-hook.sh'
    const inst = planInstall(readSettingsFile(wt), script)
    if (!inst.ok) throw new Error(inst.error)
    writeSettingsFile(wt, inst.after)
    expect(JSON.parse(readFileSync(join(wt, '.claude/settings.local.json'), 'utf8')).hooks.Stop).toBeTruthy()
    expect(readdirSync(join(wt, '.claude'))).toEqual(['settings.local.json'])
    const rem = planRemove(readSettingsFile(wt))
    if (!rem.ok) throw new Error(rem.error)
    writeSettingsFile(wt, rem.after)
    expect(JSON.parse(readFileSync(join(wt, '.claude/settings.local.json'), 'utf8'))).toEqual({})
  })

  it('keeps the permissions of an existing settings file', () => {
    const wt = mk('wt2')
    mkdirSync(join(wt, '.claude'))
    writeFileSync(join(wt, '.claude/settings.local.json'), '{}', { mode: 0o600 })
    writeSettingsFile(wt, '{"a":1}\n')
    expect(statSync(join(wt, '.claude/settings.local.json')).mode & 0o777).toBe(0o600)
  })

  it('refuses to follow a symlinked .claude or settings file (a write could be redirected)', () => {
    const wt = mk('wt3')
    const elsewhere = mk('elsewhere')
    symlinkSync(elsewhere, join(wt, '.claude'))
    expect(() => writeSettingsFile(wt, '{}')).toThrow(/symlink/)
    expect(() => readSettingsFile(wt)).toThrow(/symlink/)
    expect(readdirSync(elsewhere)).toEqual([])
    const wt4 = mk('wt4')
    mkdirSync(join(wt4, '.claude'))
    writeFileSync(join(elsewhere, 'target.json'), 'ORIGINAL')
    symlinkSync(join(elsewhere, 'target.json'), join(wt4, '.claude/settings.local.json'))
    expect(() => writeSettingsFile(wt4, '{}')).toThrow(/symlink/)
    expect(readFileSync(join(elsewhere, 'target.json'), 'utf8')).toBe('ORIGINAL')
  })
})

describe('EventsWatcher', () => {
  const setup = () => {
    const p = hookPaths(mk(`ev-${Math.random().toString(36).slice(2)}`))
    const got: string[] = []
    const w = new EventsWatcher(p, (es) => got.push(...es.map((e) => e.event)))
    w.start()
    return { p, got, w }
  }

  it('reads appended lines incrementally, once each', () => {
    const { p, got, w } = setup()
    appendFileSync(p.events, ev('UserPromptSubmit'))
    w.drain()
    appendFileSync(p.events, ev('Stop'))
    w.drain()
    w.drain()
    expect(got).toEqual(['UserPromptSubmit', 'Stop'])
    w.stop()
  })

  it('starts empty even if an old stream is lying around', () => {
    const data = mk('ev-old')
    const p = hookPaths(data)
    mkdirSync(p.dir, { recursive: true })
    writeFileSync(p.events, ev('Stop'))
    const got: string[] = []
    const w = new EventsWatcher(p, (es) => got.push(...es.map((e) => e.event)))
    w.start()
    w.drain()
    expect(got).toEqual([])
    w.stop()
  })

  it('survives garbage, a partial line completed later, truncation and a deleted/recreated file', () => {
    const { p, got, w } = setup()
    appendFileSync(p.events, 'garbage\n\u0000\u0001\n' + ev('Stop').slice(0, 20))
    w.drain()
    expect(got).toEqual([])
    appendFileSync(p.events, ev('Stop').slice(20))
    w.drain()
    expect(got).toEqual(['Stop'])
    writeFileSync(p.events, '') // truncated by someone (the watcher fires between the truncate and the next append)
    w.drain()
    appendFileSync(p.events, ev('PermissionRequest'))
    w.drain()
    rmSync(p.events)
    w.drain() // missing: no throw
    writeFileSync(p.events, ev('UserPromptSubmit'))
    w.drain()
    expect(got).toEqual(['Stop', 'PermissionRequest', 'UserPromptSubmit'])
    w.stop()
  })

  it('does not follow a symlinked events file', () => {
    const { p, got, w } = setup()
    const other = join(mk('ev-other'), 'x.log')
    writeFileSync(other, ev('Stop'))
    rmSync(p.events)
    symlinkSync(other, p.events)
    w.drain()
    expect(got).toEqual([])
    expect(existsSync(other)).toBe(true)
    w.stop()
  })

  it('delivers events through the real fs watcher without polling', async () => {
    const { p, got, w } = setup()
    // FSEvents (macOS) can miss a change made in the first instants after a watch starts, and no amount of waiting
    // afterwards brings it back. Let the watcher settle first, then write.
    await new Promise((r) => setTimeout(r, 300))
    appendFileSync(p.events, ev('Stop'))
    for (let i = 0; i < 160 && !got.length; i++) await new Promise((r) => setTimeout(r, 25))
    expect(got).toEqual(['Stop'])
    w.stop()
  })
})
