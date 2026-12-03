import { describe, expect, it } from 'vitest'
import { editorLangFor } from './editorLang'

describe('editorLangFor', () => {
  it('maps common extensions, case-insensitively, by the last path part', () => {
    expect(editorLangFor('src/App.TSX')).toBe('tsx')
    expect(editorLangFor('a/b.d.ts')).toBe('ts')
    expect(editorLangFor('package.json')).toBe('json')
    expect(editorLangFor('README.md')).toBe('markdown')
    expect(editorLangFor('x.py')).toBe('python')
  })
  it('returns null for unknown files and dotfiles without extension', () => {
    expect(editorLangFor('Makefile')).toBeNull()
    expect(editorLangFor('.env')).toBeNull()
    expect(editorLangFor('dir.d/file')).toBeNull()
    expect(editorLangFor('a.unknown')).toBeNull()
  })
})
