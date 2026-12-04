import { describe, expect, it } from 'vitest'
import { sanitizeSettings, validateBaseDir, validateClaudeArgs, validateEditorCmd, validateLabel, validatePostCreateCommand } from './settingsValidation'
import { DEFAULT_SETTINGS } from './types'

describe('sanitizeSettings', () => {
  it('clamps numbers into range', () => {
    const { value, errors } = sanitizeSettings({ scrollback: 5, fontSize: 500, statusQuietMs: 1, statusMinWorkMs: -9, statusEchoMs: 99999, gitPollMs: 100 })
    expect(errors).toEqual({})
    expect(value).toMatchObject({ scrollback: 1000, fontSize: 32, statusQuietMs: 1000, statusMinWorkMs: 0, statusEchoMs: 2000, gitPollMs: 5000 })
  })
  it('rounds fractional numbers and accepts in-range values untouched', () => {
    expect(sanitizeSettings({ fontSize: 13.6, scrollback: 20000 }).value).toMatchObject({ fontSize: 14, scrollback: 20000 })
  })
  it('keeps the update check off by default and only accepts a real boolean', () => {
    expect(DEFAULT_SETTINGS.updateCheck).toBe(false)
    expect(sanitizeSettings({ updateCheck: true }).value.updateCheck).toBe(true)
    for (const bad of ['true', 1, null, 'on']) {
      const { value, errors } = sanitizeSettings({ updateCheck: bad })
      expect(errors.updateCheck).toBeDefined()
      expect(value.updateCheck).toBe(false)
    }
  })
  it('never allows git polling faster than 5s', () => {
    expect(sanitizeSettings({ gitPollMs: 1 }).value.gitPollMs).toBe(5000)
  })
  it('rejects wrong types and keeps the previous value', () => {
    const base = { ...DEFAULT_SETTINGS, fontSize: 15 }
    const { value, errors } = sanitizeSettings({ fontSize: '20', notifyEnabled: 'yes', scrollback: NaN, gitPollMs: Infinity, cursorBlink: 1 }, base)
    expect(Object.keys(errors).sort()).toEqual(['cursorBlink', 'fontSize', 'gitPollMs', 'notifyEnabled', 'scrollback'])
    expect(value.fontSize).toBe(15)
    expect(value.notifyEnabled).toBe(base.notifyEnabled)
  })
  it('ignores unknown keys (no prototype pollution, nothing persisted)', () => {
    const { value } = sanitizeSettings(JSON.parse('{"__proto__":{"x":1},"evil":true,"fontSize":12}'))
    expect(value).not.toHaveProperty('evil')
    expect(({} as Record<string, unknown>).x).toBeUndefined()
    expect(value.fontSize).toBe(12)
  })
  it('treats non-objects as an error and leaves base intact', () => {
    expect(sanitizeSettings('x').errors._).toBeTruthy()
    expect(sanitizeSettings([1]).errors._).toBeTruthy()
    expect(sanitizeSettings(undefined).value).toEqual(DEFAULT_SETTINGS)
  })
  it('does not mutate the base', () => {
    const base = { ...DEFAULT_SETTINGS, claudeArgs: ['--a'] }
    sanitizeSettings({ claudeArgs: ['--b'] }, base)
    expect(base.claudeArgs).toEqual(['--a'])
  })
  it('clears worktreeBaseDir with empty or null', () => {
    const base = { ...DEFAULT_SETTINGS, worktreeBaseDir: '/x' }
    expect(sanitizeSettings({ worktreeBaseDir: '' }, base).value).not.toHaveProperty('worktreeBaseDir')
    expect(sanitizeSettings({ worktreeBaseDir: null }, base).value).not.toHaveProperty('worktreeBaseDir')
  })
})

describe('claudeArgs', () => {
  it('accepts an array of strings', () => {
    expect(validateClaudeArgs(['--model', 'opus', '--permission-mode', 'plan'])).toEqual({ ok: true, value: ['--model', 'opus', '--permission-mode', 'plan'] })
    expect(validateClaudeArgs([])).toEqual({ ok: true, value: [] })
  })
  it('rejects non-arrays, non-string items, control chars/newlines, and oversize', () => {
    for (const bad of ['--model opus', null, { 0: 'a' }, [1], ['a', null], ['a\nb'], ['a\u0000'], ['a\r'], ['x'.repeat(1001)], Array(51).fill('a')]) expect(validateClaudeArgs(bad).ok).toBe(false)
  })
})

describe('editorCmd', () => {
  it('matches ^[A-Za-z0-9._-]+$', () => {
    for (const ok of ['code', 'code-insiders', 'cursor', 'my_editor.v2']) expect(validateEditorCmd(ok).ok).toBe(true)
    for (const bad of ['', 'code --wait', 'a/b', '/usr/bin/code', 'code;rm', '$(x)', 'a b', 'é', 'code\n', 5, null]) expect(validateEditorCmd(bad).ok).toBe(false)
  })
})

describe('worktreeBaseDir', () => {
  it('requires an absolute path and strips trailing slashes', () => {
    expect(validateBaseDir('/Users/me/wts/')).toEqual({ ok: true, value: '/Users/me/wts' })
    expect(validateBaseDir('/')).toEqual({ ok: true, value: '/' })
    expect(validateBaseDir('  ')).toEqual({ ok: true, value: undefined })
    expect(validateBaseDir('relative/dir').ok).toBe(false)
    expect(validateBaseDir('~/wts').ok).toBe(false)
    expect(validateBaseDir('/a\0b').ok).toBe(false)
    expect(validateBaseDir(5).ok).toBe(false)
  })
})

describe('postCreateCommand', () => {
  it('accepts a single line, trims, and clears on empty', () => {
    expect(validatePostCreateCommand('  pnpm install && cp ../.env .env ')).toEqual({ ok: true, value: 'pnpm install && cp ../.env .env' })
    expect(validatePostCreateCommand('')).toEqual({ ok: true, value: undefined })
    expect(validatePostCreateCommand(null)).toEqual({ ok: true, value: undefined })
  })
  it('rejects newlines/control chars, non-strings and oversize so what is shown is what runs', () => {
    for (const bad of ['a\nb', 'a\rb', 'a\u0000b', 'a\u001b[2Jb', 7, 'x'.repeat(2001)]) expect(validatePostCreateCommand(bad).ok).toBe(false)
  })
})

describe('validateLabel', () => {
  it('trims and accepts a normal name', () => {
    expect(validateLabel('  auth work ')).toEqual({ ok: true, value: 'auth work' })
  })
  it('empty clears unless required', () => {
    expect(validateLabel('   ')).toEqual({ ok: true, value: undefined })
    expect(validateLabel(null)).toEqual({ ok: true, value: undefined })
    expect(validateLabel('', true).ok).toBe(false)
  })
  it('rejects newlines, control characters, non-strings and long names', () => {
    expect(validateLabel('a\nb').ok).toBe(false)
    expect(validateLabel('a\u0007b').ok).toBe(false)
    expect(validateLabel(5).ok).toBe(false)
    expect(validateLabel('x'.repeat(61)).ok).toBe(false)
    expect(validateLabel('x'.repeat(60)).ok).toBe(true)
  })
})

describe('terminal appearance settings', () => {
  it('clamps line height and letter spacing', () => {
    expect(sanitizeSettings({ lineHeightPct: 50, letterSpacing: 99 }).value).toMatchObject({ lineHeightPct: 100, letterSpacing: 4 })
    expect(sanitizeSettings({ lineHeightPct: 400 }).value.lineHeightPct).toBe(200)
  })
  it('accepts a normal font stack and rejects CSS/script-looking input', () => {
    expect(sanitizeSettings({ fontFamily: '"JetBrains Mono", Menlo, monospace' }).value.fontFamily).toBe('"JetBrains Mono", Menlo, monospace')
    const bad = sanitizeSettings({ fontFamily: 'x;} body{display:none' })
    expect(bad.errors.fontFamily).toBeTruthy()
    expect(bad.value.fontFamily).toBe(DEFAULT_SETTINGS.fontFamily)
    expect(sanitizeSettings({ fontFamily: 'a\nb' }).errors.fontFamily).toBeTruthy()
  })
  it('an empty font falls back to the default stack', () => {
    expect(sanitizeSettings({ fontFamily: '  ' }).value.fontFamily).toBe(DEFAULT_SETTINGS.fontFamily)
  })
  it('only known themes are accepted', () => {
    expect(sanitizeSettings({ appTheme: 'monokai' }).value.appTheme).toBe('monokai')
    expect(sanitizeSettings({ appTheme: 'neon' }).errors.appTheme).toBeTruthy()
    expect(sanitizeSettings({ appTheme: '__proto__' }).errors.appTheme).toBeTruthy()
    expect(sanitizeSettings({}).value.appTheme).toBe('fanout')
    expect(sanitizeSettings({ terminalTheme: 'graphite' }).value.terminalTheme).toBe('graphite')
    expect(sanitizeSettings({ terminalTheme: 'neon' }).errors.terminalTheme).toBeTruthy()
    expect(sanitizeSettings({ terminalTheme: '__proto__' }).errors.terminalTheme).toBeTruthy()
    expect(sanitizeSettings({ terminalTheme: 'reading' }).value.terminalTheme).toBe('reading')
  })
  it('reading width: 0 = off, otherwise clamped to 60-200, junk rejected', () => {
    expect(DEFAULT_SETTINGS.readingWidthCols).toBe(110)
    expect(sanitizeSettings({ readingWidthCols: 0 }).value.readingWidthCols).toBe(0)
    expect(sanitizeSettings({ readingWidthCols: -5 }).value.readingWidthCols).toBe(0)
    expect(sanitizeSettings({ readingWidthCols: 10 }).value.readingWidthCols).toBe(60)
    expect(sanitizeSettings({ readingWidthCols: 110.4 }).value.readingWidthCols).toBe(110)
    expect(sanitizeSettings({ readingWidthCols: 9999 }).value.readingWidthCols).toBe(200)
    const bad = sanitizeSettings({ readingWidthCols: '100' })
    expect(bad.errors.readingWidthCols).toBeTruthy()
    expect(bad.value.readingWidthCols).toBe(110)
    expect(sanitizeSettings({ readingWidthCols: NaN }).errors.readingWidthCols).toBeTruthy()
  })
  it('minimum contrast: 1-21 with one decimal kept, junk rejected', () => {
    expect(DEFAULT_SETTINGS.minimumContrastRatio).toBe(4.5)
    expect(sanitizeSettings({ minimumContrastRatio: 4.5 }).value.minimumContrastRatio).toBe(4.5)
    expect(sanitizeSettings({ minimumContrastRatio: 4.54 }).value.minimumContrastRatio).toBe(4.5)
    expect(sanitizeSettings({ minimumContrastRatio: 0 }).value.minimumContrastRatio).toBe(1)
    expect(sanitizeSettings({ minimumContrastRatio: 99 }).value.minimumContrastRatio).toBe(21)
    expect(sanitizeSettings({ minimumContrastRatio: 'high' }).errors.minimumContrastRatio).toBeTruthy()
    expect(sanitizeSettings({ minimumContrastRatio: Infinity }).errors.minimumContrastRatio).toBeTruthy()
  })
  it('markdown styling is a boolean, on by default', () => {
    expect(DEFAULT_SETTINGS.markdownStyling).toBe(true)
    expect(sanitizeSettings({ markdownStyling: true }).value.markdownStyling).toBe(true)
    const bad = sanitizeSettings({ markdownStyling: 'yes' })
    expect(bad.errors.markdownStyling).toBeTruthy()
    expect(bad.value.markdownStyling).toBe(true)
  })
  it('an old settings object without the new fields gets the defaults', () => {
    const v = sanitizeSettings({ fontSize: 15 }).value
    expect(v.markdownStyling).toBe(true)
    expect(v.readingWidthCols).toBe(110)
    expect(v.minimumContrastRatio).toBe(4.5)
  })
})
