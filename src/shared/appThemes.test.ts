import { describe, expect, it } from 'vitest'
import { APP_THEMES, isAppThemeId, resolveTerminalTheme } from './appThemes'
import type { TerminalTheme } from './terminalThemes'

describe('app themes', () => {
  const ids = Object.keys(APP_THEMES) as (keyof typeof APP_THEMES)[]
  it('every theme defines exactly the variables midnight defines', () => {
    const want = Object.keys(APP_THEMES.midnight.vars).sort()
    for (const id of ids) expect(Object.keys(APP_THEMES[id].vars).sort()).toEqual(want)
  })
  it('every colour is a hex or rgba value', () => {
    for (const id of ids) for (const [k, v] of Object.entries(APP_THEMES[id].vars)) expect(v, `${id}.${k}`).toMatch(/^(#[0-9a-f]{6}|rgba\(\d+, \d+, \d+, [\d.]+\))$/i)
  })
  it('terminal palettes have 16 colours', () => {
    for (const id of ids) {
      const a = (APP_THEMES[id].terminal as TerminalTheme).ansi
      if (a) expect(a).toHaveLength(16)
    }
  })
  it('validates ids without trusting prototype keys', () => {
    expect(isAppThemeId('monokai')).toBe(true)
    expect(isAppThemeId('nope')).toBe(false)
    expect(isAppThemeId('__proto__')).toBe(false)
    expect(isAppThemeId(undefined)).toBe(false)
  })
  it('the default terminal theme follows the app theme, an explicit one overrides it', () => {
    expect(resolveTerminalTheme('midnight', 'monokai').background).toBe('#272822')
    expect(resolveTerminalTheme('contrast', 'monokai').background).toBe('#000000')
    expect(resolveTerminalTheme('midnight', 'midnight').background).toBe('#0B0E14')
  })
})
