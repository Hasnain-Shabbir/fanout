import { describe, expect, it } from 'vitest'
import { buildIndex, copyHeader, entryFileName, findHeadings, normalizeRel, parsePointers, resolveAll, resolvePointer, sectionOf, slugify, sliceFileName, stripHeader, WHOLE_FILE_MAX_CHARS } from './scopeImport'

const ROLE = ['# R01 Super Admin', '', '## Authentication', 'Logs in.', 'Resets password.', '', '### Notes', 'Two-factor.', '', '## Registration / Login', 'Email and password.', '', '## Patients Management', 'Adds patients.', ''].join('\n')

describe('slugify / headings', () => {
  it('matches GitHub anchors for the headings in the real scope files', () => {
    expect(slugify('Registration / Login')).toBe('registration--login')
    expect(slugify('Onboarding / Authentication')).toBe('onboarding--authentication')
    expect(slugify('Provider Directories Management')).toBe('provider-directories-management')
    expect(slugify('Q&A (draft)')).toBe('qa-draft')
  })
  it('ignores # lines inside fenced code and strips closing hashes', () => {
    const h = findHeadings('# A\n```\n# not a heading\n```\n## B ##\n')
    expect(h.map((x) => [x.title, x.level, x.line])).toEqual([['A', 1, 1], ['B', 2, 5]])
  })
})

describe('sectionOf', () => {
  const hs = findHeadings(ROLE)
  it('runs to the next heading of the same or higher level and keeps sub-headings', () => {
    const s = sectionOf(ROLE, hs, hs.find((h) => h.title === 'Authentication')!)
    expect([s.startLine, s.endLine]).toEqual([3, 8])
    expect(s.text).toBe('## Authentication\nLogs in.\nResets password.\n\n### Notes\nTwo-factor.')
  })
  it('the last section runs to the end of the file, without trailing blank lines', () => {
    const s = sectionOf(ROLE, hs, hs.find((h) => h.title === 'Patients Management')!)
    expect(s.text).toBe('## Patients Management\nAdds patients.')
  })
})

describe('normalizeRel', () => {
  it('resolves . and .. and refuses to climb above the root', () => {
    expect(normalizeRel('features/../roles/R01.md')).toBe('roles/R01.md')
    expect(normalizeRel('./a//b.md')).toBe('a/b.md')
    expect(normalizeRel('../x.md')).toBeNull()
    expect(normalizeRel('a/../../x.md')).toBeNull()
  })
})

describe('parsePointers', () => {
  const exists = (r: string) => ['roles/R01-super-admin.md', 'roles/R02-attorney.md', 'cross-cutting/C07-hipaa.md', 'analysis/questions.md'].includes(r)
  it('markdown links resolve against the entry folder and carry the anchor', () => {
    const t = 'Sections: [R01 › Authentication](../roles/R01-super-admin.md#authentication); [R02](../roles/R02-attorney.md#registration--login) and [web](https://x.com/a.md) and [pic](../a.png)'
    expect(parsePointers(t, 'features/F01.md', exists)).toEqual([
      { file: 'roles/R01-super-admin.md', anchor: 'authentication', raw: '[R01 › Authentication](../roles/R01-super-admin.md#authentication)' },
      { file: 'roles/R02-attorney.md', anchor: 'registration--login', raw: '[R02](../roles/R02-attorney.md#registration--login)' }
    ])
  })
  it('citations: path › Heading (source lines), several per line', () => {
    const t = '**Source**\nroles/R01-super-admin.md › Authentication (source L51-L57); cross-cutting/C07-hipaa.md (2FA for web portal accounts)'
    const p = parsePointers(t, 'clickup-tasks/phase-1/frontend/01.md', exists)
    expect(p.map((x) => [x.file, x.headings ?? null])).toEqual([['roles/R01-super-admin.md', ['Authentication']], ['cross-cutting/C07-hipaa.md', null]])
  })
  it('comma-separated headings become candidates', () => {
    const [p] = parsePointers('roles/R02-attorney.md › Registration / Login, Patients Management', 'x/t.md', exists)
    expect(p.headings).toEqual(['Registration / Login, Patients Management', 'Registration / Login', 'Patients Management'])
  })
  it('only paths that really exist count, and an entry never points at itself', () => {
    expect(parsePointers('see nope/missing.md and roles/R01-super-admin.md', 'roles/R01-super-admin.md', exists)).toEqual([])
    expect(parsePointers('see nope/missing.md', 'a/b.md', exists)).toEqual([])
  })
  it('a link target is not also reported as a citation, and duplicates collapse', () => {
    const t = '[a](../roles/R01-super-admin.md#authentication) [b](../roles/R01-super-admin.md#authentication)'
    expect(parsePointers(t, 'features/F01.md', exists)).toHaveLength(1)
  })
  it('links that climb out of the reference root are dropped', () => {
    expect(parsePointers('[x](../../../etc/passwd.md#a)', 'features/F01.md', exists)).toEqual([])
  })
})

describe('resolvePointer / resolveAll', () => {
  it('anchor and heading pointers cut the section verbatim', () => {
    const a = resolvePointer(ROLE, { file: 'r.md', anchor: 'registration--login', raw: '' })
    expect(a.ok && a.section.text).toBe('## Registration / Login\nEmail and password.')
    const b = resolvePointer(ROLE, { file: 'r.md', headings: ['Authentication'], raw: '' })
    expect(b.ok && b.section.startLine).toBe(3)
  })
  it('a missing section is reported as missed, not silently dropped', () => {
    const r = resolvePointer(ROLE, { file: 'r.md', anchor: 'nope', raw: '' })
    expect(r).toMatchObject({ ok: false, severity: 'missed' })
  })
  it('a bare small file is copied whole; a large one is skipped with a reason', () => {
    expect(resolvePointer('# T\nbody\n', { file: 'c.md', raw: '' })).toMatchObject({ ok: true, whole: true })
    const big = 'x'.repeat(WHOLE_FILE_MAX_CHARS + 1)
    expect(resolvePointer(big, { file: 'big.md', raw: '' })).toMatchObject({ ok: false, severity: 'skipped' })
  })
  it('comma-separated headings: every part is copied when the whole string is not a heading', () => {
    const r = resolveAll(ROLE, { file: 'r.md', headings: ['Registration / Login, Patients Management', 'Registration / Login', 'Patients Management'], raw: '' })
    expect(r.map((x) => (x.ok ? x.section.title : 'miss'))).toEqual(['Registration / Login', 'Patients Management'])
  })
  it('a heading that itself contains a comma is taken whole', () => {
    const t = '## Orders, Referrals\nbody\n## Orders\nother'
    const r = resolveAll(t, { file: 'r.md', headings: ['Orders, Referrals', 'Orders', 'Referrals'], raw: '' })
    expect(r).toHaveLength(1)
    expect(r[0].ok && r[0].section.title).toBe('Orders, Referrals')
  })
})

describe('headers, names and index', () => {
  it('the header is invisible markdown and round-trips', () => {
    const h = copyHeader({ source: 'roles/R01.md', section: 'Authentication', lines: [51, 57], copied: '2026-11-26T00:00:00.000Z' })
    expect(h).toContain('source: roles/R01.md')
    expect(h).toContain('lines: 51-57')
    expect(stripHeader(h + 'BODY')).toBe('BODY')
  })
  it('file names are stable and filesystem-safe', () => {
    expect(sliceFileName(3, 'roles/R01-super-admin.md', 'Registration / Login')).toBe('03-R01-super-admin--registration-login.md')
    expect(entryFileName('clickup-tasks/phase-1/frontend/01-auth.md')).toBe('frontend--01-auth.md')
    expect(sliceFileName(1, 'a.md', '???')).toBe('01-a--section.md')
  })
  it('the index lists entries, slices and what could not be copied, with a token total', () => {
    const idx = buildIndex({
      groupName: 'F01 Auth',
      referenceName: 'sina-crm',
      importedAt: '2026-11-26',
      entries: [{ file: 'entries/features--F01.md', source: 'features/F01.md', tokens: 100, referencedBy: [] }],
      slices: [{ file: 'slices/01-R01--authentication.md', source: 'roles/R01.md', section: 'Authentication', lines: [51, 57], tokens: 40, referencedBy: ['features/F01.md'] }],
      unresolved: [{ from: 'features/F01.md', raw: '[x](../a.md#nope)', reason: 'no section', severity: 'missed' }, { from: 'features/F01.md', raw: 'roles/R02.md', reason: 'whole file too large', severity: 'skipped' }],
      truncated: false
    })
    expect(idx).toContain('about 140 tokens')
    expect(idx).toContain('Not copied: needs attention')
    expect(idx).toContain('whole files that are too large')
    expect(idx).toContain('| [slices/01-R01--authentication.md](slices/01-R01--authentication.md) | roles/R01.md | Authentication | 51-57 | 40 | features/F01.md |')
  })
})
