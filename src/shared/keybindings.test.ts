import { describe, expect, it } from 'vitest'
import { APP_ACTIONS, DEFAULT_TERMINAL_KEYS, actionForEvent, canonicalCombo, comboFromEvent, decodeSend, effectiveBindings, encodeSend, parseCombo, validateKeybindings, validateTerminalKeys } from './keybindings'

const ev = (code: string, o: Partial<{ metaKey: boolean; ctrlKey: boolean; altKey: boolean; shiftKey: boolean }> = {}) => ({ metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, code, ...o })

describe('combos', () => {
  it('parses and canonicalises in a fixed modifier order', () => {
    expect(canonicalCombo('shift+cmd+p')).toBe('Cmd+Shift+P')
    expect(canonicalCombo('Option+Left')).toBe('Alt+Left')
    expect(canonicalCombo('Cmd+\\')).toBe('Cmd+\\')
    expect(canonicalCombo('Cmd+,')).toBe('Cmd+,')
  })
  it('rejects junk', () => {
    for (const bad of ['', 'Cmd+', 'Cmd+Foo', 'Hyper+P', '+', 'Cmd++', 'Cmd+Shift']) expect(parseCombo(bad)).toBeNull()
  })
  it('turns a keydown into the same canonical text', () => {
    expect(comboFromEvent(ev('KeyP', { metaKey: true, shiftKey: true }))).toBe('Cmd+Shift+P')
    expect(comboFromEvent(ev('ArrowLeft', { altKey: true }))).toBe('Alt+Left')
    expect(comboFromEvent(ev('ShiftLeft', { shiftKey: true }))).toBeNull()
  })
})

describe('app actions', () => {
  it('defaults: ⌘P goes to a file (like VS Code), ⌘⇧P switches worktree, the rest as before', () => {
    expect(actionForEvent(ev('KeyP', { metaKey: true }))).toBe('go-to-file')
    expect(actionForEvent(ev('KeyP', { metaKey: true, shiftKey: true }))).toBe('quick-switch')
    expect(actionForEvent(ev('Comma', { metaKey: true }))).toBe('open-settings')
    expect(actionForEvent(ev('Backslash', { metaKey: true }))).toBe('toggle-split')
    expect(actionForEvent(ev('Backslash', { metaKey: true, shiftKey: true }))).toBe('split-down')
    expect(actionForEvent(ev('BracketLeft', { metaKey: true, shiftKey: true }))).toBe('prev-worktree')
    expect(actionForEvent(ev('Digit3', { metaKey: true }))).toBe('jump:3')
    expect(actionForEvent(ev('KeyP'))).toBeNull()
    expect(actionForEvent(ev('KeyP', { metaKey: true, altKey: true }))).toBeNull()
  })
  it('an override replaces the default combo', () => {
    const o = { 'quick-switch': 'Cmd+Y' }
    expect(actionForEvent(ev('KeyY', { metaKey: true }), o)).toBe('quick-switch')
    expect(actionForEvent(ev('KeyP', { metaKey: true, shiftKey: true }), o)).toBeNull()
    expect(effectiveBindings(o)['new-shell']).toBe('Cmd+T')
  })
  it('validation: known actions, Cmd required, no duplicates, no digit jump hijack', () => {
    expect(validateKeybindings({ 'quick-switch': 'cmd+y' })).toEqual({ ok: true, value: { 'quick-switch': 'Cmd+Y' } })
    expect(validateKeybindings({ nope: 'Cmd+K' }).ok).toBe(false)
    expect(validateKeybindings({ 'quick-switch': 'Ctrl+K' }).ok).toBe(false)
    expect(validateKeybindings({ 'quick-switch': 'K' }).ok).toBe(false)
    expect(validateKeybindings({ 'quick-switch': 'Cmd+T' }).ok).toBe(false) // collides with new-shell
    expect(validateKeybindings({ 'quick-switch': 'Cmd+T', 'new-shell': 'Cmd+Y' }).ok).toBe(true) // swap away first: fine
    expect(validateKeybindings({ 'quick-switch': 'Cmd+4' }).ok).toBe(false)
    for (const r of ['Cmd+C', 'Cmd+K', 'Cmd+Shift+C', 'cmd+q']) expect(validateKeybindings({ 'quick-switch': r }).ok).toBe(false)
    expect(validateKeybindings([]).ok).toBe(false)
    expect(validateKeybindings('x').ok).toBe(false)
  })
  it('every default is unique and valid', () => {
    expect(validateKeybindings({}).ok).toBe(true)
    expect(new Set(APP_ACTIONS.map((a) => a.combo)).size).toBe(APP_ACTIONS.length)
  })
})

describe('terminal keys', () => {
  it('the defaults are valid', () => {
    expect(validateTerminalKeys(DEFAULT_TERMINAL_KEYS).ok).toBe(true)
  })
  it('requires a modifier for typing keys and something to send', () => {
    expect(validateTerminalKeys({ A: 'x' }).ok).toBe(false)
    expect(validateTerminalKeys({ 'Shift+A': 'x' }).ok).toBe(false)
    expect(validateTerminalKeys({ Enter: '\r' }).ok).toBe(false)
    expect(validateTerminalKeys({ F5: 'x' }).ok).toBe(true)
    expect(validateTerminalKeys({ 'Cmd+K': '' }).ok).toBe(false)
    expect(validateTerminalKeys({ 'Cmd+K': 'x'.repeat(33) }).ok).toBe(false)
    expect(validateTerminalKeys({ 'cmd+k': 'a', 'Cmd+K': 'b' }).ok).toBe(false)
  })
  it('canonicalises the combo keys', () => {
    expect(validateTerminalKeys({ 'option+left': '\x1bb' })).toEqual({ ok: true, value: { 'Alt+Left': '\x1bb' } })
  })
  it('escape encoding round-trips', () => {
    for (const s of ['\x1b\r', '\x15', 'a\\b', '\t', '\x1b[1;3D']) expect(decodeSend(encodeSend(s))).toBe(s)
    expect(encodeSend('\x1b\r')).toBe('\\x1b\\r')
    expect(decodeSend('\\e[A')).toBe('\x1b[A')
  })
})
