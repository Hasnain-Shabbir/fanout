import { describe, expect, it } from 'vitest'
import { isGroupFileEditable, validateGroupFilePath } from './groupFiles'

describe('validateGroupFilePath', () => {
  it('accepts plain relative text files', () => {
    for (const p of ['BRIEF.md', 'design/erd.mmd', 'decisions/0001-use-queue.md', 'notes.txt', 'a/b/c.json']) expect(validateGroupFilePath(p).ok, p).toBe(true)
  })
  it('refuses escapes, odd names and other types', () => {
    for (const p of ['', '/etc/passwd.md', '../x.md', 'a/../x.md', 'a//b.md', '.hidden.md', 'a/.git.md', 'a\\b.md', 'a b.md', 'x.sh', 'x', 'a/b/c/d.md', 'dir/', 'x.md.', 'ü.md']) expect(validateGroupFilePath(p).ok, p).toBe(false)
    expect(validateGroupFilePath(42).ok).toBe(false)
  })
})

describe('isGroupFileEditable', () => {
  it('protects the generated file and the scope copies', () => {
    expect(isGroupFileEditable('GROUP.md')).toBe(false)
    expect(isGroupFileEditable('scope/SCOPE-INDEX.md')).toBe(false)
    expect(isGroupFileEditable('BRIEF.md')).toBe(true)
    expect(isGroupFileEditable('decisions/0001-x.md')).toBe(true)
    expect(isGroupFileEditable('../x.md')).toBe(false)
  })
})
