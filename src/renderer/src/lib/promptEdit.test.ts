import { describe, expect, it } from 'vitest'
import { GUTTER_COLS, cursorIndex, deleteSequence, extendSelection, isInsideRules, isRuleRow, looksLikePromptRow, promptChars, selectedText, selectionCells, wordLeft, wordRight, type PChar } from './promptEdit'

/** Cells for "❯ " + text, wide characters take 2 columns. */
const row = (text: string): PChar[] => {
  const cells: PChar[] = [{ text: '❯', col: 0, width: 1 }, { text: ' ', col: 1, width: 1 }]
  let col = GUTTER_COLS
  for (const ch of text) {
    const w = /[一-鿿]/.test(ch) ? 2 : 1
    cells.push({ text: ch, col, width: w })
    col += w
  }
  return cells
}
const chars = (t: string) => promptChars(row(t))

describe('recognising the prompt', () => {
  it('finds rules and a row between them', () => {
    const rule = '─'.repeat(60)
    expect(isRuleRow(rule)).toBe(true)
    expect(isRuleRow('─── short')).toBe(false)
    const rows = ['x', rule, '❯ hello', rule, 'footer']
    expect(isInsideRules(rows, 2)).toBe(true)
    expect(isInsideRules(rows, 0)).toBe(false)
    expect(isInsideRules(['❯ hello', rule], 0)).toBe(false)
  })
  it('accepts prompt rows but not numbered menu options', () => {
    expect(looksLikePromptRow('❯ hello')).toBe(true)
    expect(looksLikePromptRow('! ls')).toBe(true)
    expect(looksLikePromptRow('❯ 1. Yes')).toBe(false)
    expect(looksLikePromptRow('  plain')).toBe(false)
  })
})

describe('characters and the cursor', () => {
  it('drops the gutter and trailing blanks', () => {
    expect(chars('hi  ').map((c) => c.text).join('')).toBe('hi')
  })
  it('maps the cursor column to a character index', () => {
    const c = chars('hello')
    expect(cursorIndex(c, 2)).toBe(0)
    expect(cursorIndex(c, 7)).toBe(5)
    expect(cursorIndex(c, 4)).toBe(2)
  })
  it('counts a wide character as one character but two columns', () => {
    const c = chars('a世b')
    expect(c.length).toBe(3)
    expect(cursorIndex(c, 5)).toBe(2) // after a(2) 世(3-4)
    expect(selectionCells(c, { anchor: 1, head: 2 })).toEqual({ col: 3, length: 2 })
  })
})

describe('word movement', () => {
  const c = chars('hello big-world  foo')
  it('moves by word like macOS', () => {
    expect(wordRight(c, 0)).toBe(5)
    expect(wordRight(c, 5)).toBe(9)
    expect(wordRight(c, 9)).toBe(15)
    expect(wordRight(c, 20)).toBe(20)
    expect(wordLeft(c, 20)).toBe(17)
    expect(wordLeft(c, 17)).toBe(10)
    expect(wordLeft(c, 0)).toBe(0)
  })
})

describe('selection', () => {
  const c = chars('hello big world')
  it('starts at the cursor and grows word by word in both directions', () => {
    let s = extendSelection(null, 'word-left', c, 15)
    expect(s).toEqual({ anchor: 15, head: 10 })
    s = extendSelection(s, 'word-left', c, 15)
    expect(s).toEqual({ anchor: 15, head: 6 })
    s = extendSelection(s, 'word-right', c, 15)
    expect(s).toEqual({ anchor: 15, head: 9 })
    expect(selectedText(c, s)).toBe(' world')
  })
  it('selects to the line start and end, and everything', () => {
    expect(extendSelection(null, 'line-start', c, 6)).toEqual({ anchor: 6, head: 0 })
    expect(extendSelection(null, 'line-end', c, 6)).toEqual({ anchor: 6, head: 15 })
    expect(extendSelection({ anchor: 3, head: 4 }, 'all', c, 6)).toEqual({ anchor: 0, head: 15 })
  })
  it('gives the highlight range in cells', () => {
    expect(selectionCells(c, { anchor: 10, head: 15 })).toEqual({ col: 12, length: 5 })
    expect(selectionCells(c, { anchor: 4, head: 4 })).toBeNull()
  })
})

describe('deleteSequence', () => {
  it('steps the cursor to the selection end, then backspaces once per character', () => {
    expect(deleteSequence(15, { anchor: 15, head: 10 })).toBe('\x7f'.repeat(5))
    expect(deleteSequence(15, { anchor: 10, head: 15 })).toBe('\x7f'.repeat(5))
    expect(deleteSequence(3, { anchor: 5, head: 8 })).toBe('\x1b[C'.repeat(5) + '\x7f'.repeat(3))
    expect(deleteSequence(10, { anchor: 2, head: 6 })).toBe('\x1b[D'.repeat(4) + '\x7f'.repeat(4))
  })
  it('refuses nothing-to-delete and absurd sizes', () => {
    expect(deleteSequence(3, { anchor: 4, head: 4 })).toBeNull()
    expect(deleteSequence(0, { anchor: 0, head: 5000 })).toBeNull()
  })
})
