import { describe, expect, it } from 'vitest'
import { folderFor, sessionLabel, worktreeLabel } from './names'

const wt = { path: '/r/a', branch: 'feat/x', head: 'abcdef1234' }

describe('names', () => {
  it('worktree: custom label wins, then branch, then detached head', () => {
    expect(worktreeLabel({ worktreeNames: { '/r/a': 'Auth work' } }, wt)).toBe('Auth work')
    expect(worktreeLabel({}, wt)).toBe('feat/x')
    expect(worktreeLabel({}, { ...wt, branch: null })).toBe('(detached abcdef1)')
  })
  it('ignores empty or non-string labels from a hand-edited config', () => {
    expect(worktreeLabel({ worktreeNames: { '/r/a': '  ' } }, wt)).toBe('feat/x')
    expect(worktreeLabel({ worktreeNames: { '/r/a': 5 as unknown as string } }, wt)).toBe('feat/x')
  })
  it('session: custom label wins over the file title', () => {
    expect(sessionLabel({ sessionNames: { s1: 'PR draft' } }, 's1', 'fix the thing')).toBe('PR draft')
    expect(sessionLabel({}, 's1', 'fix the thing')).toBe('fix the thing')
  })
})

describe('folderFor', () => {
  it('turns a branch name into a safe folder name', () => {
    expect(folderFor('feature/auth-ui')).toBe('feature-auth-ui')
    expect(folderFor('  fix: login bug!  ')).toBe('fix-login-bug')
    expect(folderFor('v1.2_rc')).toBe('v1.2_rc')
    expect(folderFor('../../etc')).toBe('etc')
    expect(folderFor('///')).toBe('')
  })
})
