import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { importScope, scopeFiles, scopeStatus } from './scope'
import { stripHeader } from '../../shared/scopeImport'

let root: string, ref: string, group: string, outside: string
const put = (rel: string, text: string) => {
  const p = join(ref, rel)
  mkdirSync(join(p, '..'), { recursive: true })
  writeFileSync(p, text)
}
const treeHash = (dir: string): string => {
  const h = createHash('sha256')
  const walk = (d: string) => {
    for (const e of readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const p = join(d, e.name)
      if (e.isDirectory()) walk(p)
      else h.update(p.slice(dir.length) + readFileSync(p))
    }
  }
  walk(dir)
  return h.digest('hex')
}

const ROLE_R01 = ['# R01 Super Admin', '', '## Authentication', 'Logs in with credentials.', 'Resets the password.', '', '## Facilities Management', 'Invites facilities.', ''].join('\n')
const ROLE_R02 = ['# R02 Attorney', '', '## Registration / Login', 'Email and password.', '', '## Patients Management', 'Adds patients.', ''].join('\n')
const C07 = '# C07 HIPAA\n\nTwo-factor for web accounts.\nAuto logout after inactivity.\n'
const FEATURE = ['# F01 Auth', '', 'Sections: [R01 › Authentication](../roles/R01-super-admin.md#authentication); [R02](../roles/R02-attorney.md#registration--login)', 'Cross-cutting: [C07](../cross-cutting/C07-hipaa.md)', 'Missing: [gone](../roles/R09-gone.md#x) and [nosection](../roles/R01-super-admin.md#nope)', ''].join('\n')
const TASK = ['# Frontend 01', '', '## [FE] Login screens', '', '**Source**', 'roles/R01-super-admin.md › Authentication (source L51-L57); roles/R02-attorney.md › Registration / Login, Patients Management', ''].join('\n')

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'wt-scope-'))
  ref = join(root, 'sina-crm')
  group = join(root, 'group')
  outside = join(root, 'outside')
  mkdirSync(ref)
  mkdirSync(group)
  mkdirSync(outside)
  put('roles/R01-super-admin.md', ROLE_R01)
  put('roles/R02-attorney.md', ROLE_R02)
  put('cross-cutting/C07-hipaa.md', C07)
  put('features/F01-auth.md', FEATURE)
  put('clickup-tasks/phase-1/frontend/01-auth.md', TASK)
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

const run = (entries: string[]) => importScope({ referenceDir: ref, entries, groupDir: group, groupName: 'F01 Auth', now: new Date('2026-11-26T10:00:00Z') })

describe('importScope', () => {
  it('copies the entry files whole and every pointed-to section word for word, with provenance', () => {
    const r = run(['features/F01-auth.md', 'clickup-tasks/phase-1/frontend/01-auth.md'])
    expect(r.entries).toBe(2)
    expect(r.slices).toBe(4) // R01 Authentication, R02 Registration / Login, C07 (whole file), R02 Patients Management (R01 Authentication is pointed at twice but copied once)
    const files = scopeFiles(group)
    expect(files).toContain('SCOPE-INDEX.md')
    expect(files).toContain('manifest.json')
    const auth = files.find((f) => f.includes('R01-super-admin--authentication'))!
    const body = readFileSync(join(group, 'scope', auth), 'utf8')
    expect(stripHeader(body)).toBe('## Authentication\nLogs in with credentials.\nResets the password.\n')
    expect(body).toContain('source: roles/R01-super-admin.md')
    expect(body).toContain('lines: 3-5')
    const entry = readFileSync(join(group, 'scope/entries/features--F01-auth.md'), 'utf8')
    expect(stripHeader(entry)).toBe(FEATURE)
  })

  it('the same section pointed at from two entries is copied once and records both', () => {
    run(['features/F01-auth.md', 'clickup-tasks/phase-1/frontend/01-auth.md'])
    const m = JSON.parse(readFileSync(join(group, 'scope/manifest.json'), 'utf8'))
    const auth = m.items.filter((i: { section?: string }) => i.section === 'Authentication')
    expect(auth).toHaveLength(1)
    expect(auth[0].referencedBy.sort()).toEqual(['clickup-tasks/phase-1/frontend/01-auth.md', 'features/F01-auth.md'])
  })

  it('comma-separated headings in a citation each become a slice', () => {
    run(['clickup-tasks/phase-1/frontend/01-auth.md'])
    const m = JSON.parse(readFileSync(join(group, 'scope/manifest.json'), 'utf8'))
    expect(m.items.filter((i: { kind: string }) => i.kind === 'slice').map((i: { section: string }) => i.section).sort()).toEqual(['Authentication', 'Patients Management', 'Registration / Login'])
  })

  it('reports what it could not copy instead of dropping it silently', () => {
    const r = run(['features/F01-auth.md'])
    const reasons = r.unresolved.map((u) => u.reason)
    expect(reasons.some((x) => /cannot be read/.test(x))).toBe(true) // R09-gone.md
    expect(reasons.some((x) => /no section "#nope"/.test(x))).toBe(true)
    expect(readFileSync(join(group, 'scope/SCOPE-INDEX.md'), 'utf8')).toContain('Not copied: needs attention')
  })

  it('never writes anything to the reference folder', () => {
    const before = treeHash(ref)
    run(['features/F01-auth.md', 'clickup-tasks/phase-1/frontend/01-auth.md'])
    expect(treeHash(ref)).toBe(before)
  })

  it('does not read outside the reference folder: ../ links and symlinks out are refused', () => {
    writeFileSync(join(outside, 'secret.md'), '# Secret\nTOP SECRET\n')
    symlinkSync(join(outside, 'secret.md'), join(ref, 'roles/R07-link.md'))
    put('features/F99-evil.md', '[a](../../outside/secret.md#secret) [b](../roles/R07-link.md#secret)\nroles/R07-link.md › Secret\n')
    const r = run(['features/F99-evil.md'])
    const all = scopeFiles(group).map((f) => readFileSync(join(group, 'scope', f), 'utf8')).join('\n')
    expect(all).not.toContain('TOP SECRET')
    expect(r.slices).toBe(0)
  })

  it('an entry that is outside the reference, missing or not markdown is reported, not read', () => {
    const r = run(['../outside/secret.md', 'nope.md', 'roles/R01-super-admin.md'])
    expect(r.entries).toBe(1)
    expect(r.unresolved.length).toBeGreaterThanOrEqual(1)
  })

  it('re-importing replaces the previous copy (no stale files left behind)', () => {
    run(['features/F01-auth.md', 'clickup-tasks/phase-1/frontend/01-auth.md'])
    const before = scopeFiles(group).length
    run(['roles/R01-super-admin.md'])
    const after = scopeFiles(group)
    expect(after.length).toBeLessThan(before)
    expect(after.some((f) => f.includes('F01-auth'))).toBe(false)
    expect(readdirSync(group).filter((n) => n.startsWith('scope.tmp'))).toEqual([])
  })

  it('stops at the slice limit and says so', () => {
    const heads = Array.from({ length: 205 }, (_, i) => `## S${i}\nbody ${i}\n`).join('\n')
    put('roles/big.md', '# Big\n\n' + heads)
    put('features/Fbig.md', Array.from({ length: 205 }, (_, i) => `[s](../roles/big.md#s${i})`).join(' '))
    const r = run(['features/Fbig.md'])
    expect(r.slices).toBe(200)
    expect(r.truncated).toBe(true)
  })
})

describe('scopeStatus', () => {
  it('is null before any import', () => {
    expect(scopeStatus({ referenceDir: ref, groupDir: group })).toBeNull()
  })
  it('reports same, then changed after the original is edited, and missing after it is deleted', () => {
    run(['features/F01-auth.md', 'clickup-tasks/phase-1/frontend/01-auth.md'])
    const st = () => scopeStatus({ referenceDir: ref, groupDir: group })!
    expect(st().items.every((i) => i.state === 'same')).toBe(true)
    put('roles/R01-super-admin.md', ROLE_R01.replace('Resets the password.', 'Resets the password and revokes sessions.'))
    const changed = st().items.filter((i) => i.state === 'changed')
    expect(changed.map((i) => i.section)).toEqual(['Authentication']) // only that section: Facilities Management is not copied
    rmSync(join(ref, 'cross-cutting/C07-hipaa.md'))
    expect(st().items.find((i) => i.source.includes('C07'))!.state).toBe('missing')
  })
  it('without a reference folder everything is missing, but the status is still readable', () => {
    run(['features/F01-auth.md'])
    const s = scopeStatus({ referenceDir: undefined, groupDir: group })!
    expect(s.items.every((i) => i.state === 'missing')).toBe(true)
  })
})
