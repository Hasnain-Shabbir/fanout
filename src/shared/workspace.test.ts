import { describe, expect, it } from 'vitest'
import { buildWorkspace, validateFolders, validateWorkspaceName, workspaceFileName } from './workspace'

const f = (path: string, name = path.split('/').pop()!) => ({ path, name })

describe('buildWorkspace', () => {
  it('lists the worktrees as absolute folders with labels, valid JSON, trailing newline', () => {
    const text = buildWorkspace([f('/w/fe-worktrees/auth', 'saas-frontend / auth'), f('/w/be-worktrees/auth', 'saas-backend / auth')])
    expect(text.endsWith('\n')).toBe(true)
    expect(JSON.parse(text)).toEqual({
      folders: [
        { path: '/w/fe-worktrees/auth', name: 'saas-frontend / auth' },
        { path: '/w/be-worktrees/auth', name: 'saas-backend / auth' }
      ],
      settings: {}
    })
  })
  it('keeps labels unique', () => {
    const j = JSON.parse(buildWorkspace([f('/a/x', 'p / x'), f('/b/x', 'p / x')]))
    expect(j.folders.map((x: { name: string }) => x.name)).toEqual(['p / x', 'p / x (2)'])
  })
  it('refuses fewer than two, duplicates, relative paths and absurd counts', () => {
    expect(() => buildWorkspace([f('/a')])).toThrow(/at least two/)
    expect(validateFolders([f('/a'), f('/a')])).toMatch(/twice/)
    expect(validateFolders([f('/a'), f('rel/b')])).toMatch(/absolute/)
    expect(validateFolders(Array.from({ length: 13 }, (_, i) => f(`/w/${i}`)))).toMatch(/At most/)
  })
})

describe('validateWorkspaceName', () => {
  it('accepts sensible names and strips a typed extension', () => {
    expect(validateWorkspaceName('auth feature')).toEqual({ ok: true, value: 'auth feature' })
    expect(validateWorkspaceName(' auth.code-workspace ')).toEqual({ ok: true, value: 'auth' })
    expect(workspaceFileName('auth')).toBe('auth.code-workspace')
  })
  it.each(['', '  ', '../evil', 'a/b', '.hidden', 'a\\b', 'x'.repeat(61), 'a..b', 'trailing.', 'tab\there', 5 as unknown as string])('rejects %j', (n) => {
    expect(validateWorkspaceName(n).ok).toBe(false)
  })
})
