import { describe, expect, it } from 'vitest'
import { blockFrom, blockText, styleLines, styleRange, type Span } from './mdStyle'

const kinds = (line: string, k: Span['kind']) => styleLines([line])[0].spans.filter((s) => s.kind === k).map((s) => line.slice(s.start, s.end))

describe('markdown styling rules', () => {
  it('styles headings (marker dim, text heading) and keeps every character in range', () => {
    const s = styleLines(['## Summary'])[0]
    expect(s.spans.map((x) => [x.kind, '## Summary'.slice(x.start, x.end)])).toEqual([['marker', '##'], ['heading', 'Summary']])
  })
  it('does not treat a single # (shell comment) or a hashtag as a heading', () => {
    expect(styleLines(['# a comment'])[0].spans).toEqual([])
    expect(styleLines(['##nospace'])[0].spans).toEqual([])
  })
  it('bold: markers dim, content bold; needs non-space edges', () => {
    expect(kinds('the **big** deal', 'bold')).toEqual(['big'])
    expect(kinds('the **big** deal', 'marker')).toEqual(['**', '**'])
    expect(kinds('2 ** 3 ** 4', 'bold')).toEqual([])
  })
  it('code spans: ticks dim, content code; bold inside code is left alone', () => {
    expect(kinds('use `min-width: 0` here', 'code')).toEqual(['min-width: 0'])
    expect(kinds('`a **b** c`', 'bold')).toEqual([])
  })
  it('bullets get an accent on the marker only', () => {
    expect(kinds('- item', 'bullet')).toEqual(['-'])
    expect(kinds('  * item', 'bullet')).toEqual(['*'])
    expect(kinds('-item', 'bullet')).toEqual([])
  })
  it('spans are sorted and never overlap', () => {
    const line = '- `a` and **b** and `c`'
    const sp = styleLines([line])[0].spans
    for (let i = 1; i < sp.length; i++) expect(sp[i].start).toBeGreaterThanOrEqual(sp[i - 1].end)
  })
  it('diff fences tint added and removed lines, and only inside a diff fence', () => {
    const out = styleLines(['text', '```diff', '@@ -1 +1 @@', '- old', '+ new', '--- a/file', '+++ b/file', '  ctx', '```', '- not a diff'])
    expect(out.map((x) => x.fill)).toEqual([undefined, undefined, undefined, 'del', 'add', undefined, undefined, undefined, undefined, undefined])
    expect(out[1].fence).toEqual({ open: true, lang: 'diff' })
    expect(out[8].fence).toEqual({ open: false, lang: 'diff' })
    expect(out[2].spans[0].kind).toBe('hunk')
  })
  it('indented diff lines (Claude indents its output) still count', () => {
    const out = styleLines(['    ```diff', '    + added', '    - gone', '    ```'])
    expect(out.map((x) => x.fill)).toEqual([undefined, 'add', 'del', undefined])
  })
  it('code in other languages is not markdown-styled', () => {
    const out = styleLines(['```ts', 'const a = `x` ** 2; // **not bold**', '## not a heading', '```'])
    expect(out[1].spans).toEqual([])
    expect(out[2].spans).toEqual([])
  })
  it('text / markdown / bare fences are styled as markdown', () => {
    for (const lang of ['text', 'markdown', 'md', '']) {
      const out = styleLines(['```' + lang, '**Before:** it broke', '```'])
      expect(out[1].spans.some((s) => s.kind === 'bold')).toBe(true)
    }
  })
  it('a ```diff nested in a ```text block is its own block (the PR-in-a-code-block case)', () => {
    const out = styleLines(['```text', '## Evidence', '```diff', '- old', '+ new', '```', '**after**', '```', 'outside'])
    expect(out.map((x) => x.fill)).toEqual([undefined, undefined, undefined, 'del', 'add', undefined, undefined, undefined, undefined])
    expect(out[2].fence).toEqual({ open: true, lang: 'diff' })
    expect(out[5].fence).toEqual({ open: false, lang: 'diff' })
    expect(out[7].fence).toEqual({ open: false, lang: 'text' })
    expect(out[1].spans.some((s) => s.kind === 'heading')).toBe(true) // still markdown inside the outer text block
    expect(out[6].spans.some((s) => s.kind === 'bold')).toBe(true) // back in the text block after the diff closed
    expect(out[8].spans).toEqual([]) // outside everything
  })
  it('lines with nothing to style cost nothing and carry no spans', () => {
    expect(styleLines(['just words here', ''])).toEqual([{ spans: [] }, { spans: [] }])
  })
  it('an unclosed fence at the end of the window does not throw', () => {
    expect(() => styleLines(['```diff', '+ x'])).not.toThrow()
  })
})

describe('plan and question text', () => {
  it('question labels are styled up to the colon (the ❓ and the question text stay plain)', () => {
    expect(kinds('❓ Q3 - Mac Intel build: Do you want Intel too?', 'label')).toEqual(['Q3 - Mac Intel build:'])
    expect(kinds('Q12 - Name: x', 'label')).toEqual(['Q12 - Name:'])
    expect(kinds('Question: x', 'label')).toEqual([])
    expect(kinds('Q3 and then no colon within reach', 'label')).toEqual([])
  })
  it('answer / recommendation lines are styled whole', () => {
    expect(kinds('➡️ Stay arm64-only for v1.', 'answer')).toEqual(['➡️ Stay arm64-only for v1.'])
    expect(kinds('  Recommended: off', 'answer')).toEqual(['Recommended: off'])
    expect(kinds('a -> b in code', 'answer')).toEqual([])
  })
  it('dividers are dimmed, but a diff header is not a divider', () => {
    expect(kinds('---', 'marker')).toEqual(['---'])
    expect(kinds('  ─────────', 'marker')).toEqual(['─────────'])
    expect(styleLines(['--- a/file.ts'])[0].spans).toEqual([])
  })
  it('numbered steps get an accent on the number only', () => {
    expect(kinds('1. Add the setting', 'bullet')).toEqual(['1.'])
    expect(kinds('  2) Validate it', 'bullet')).toEqual(['2)'])
    expect(kinds('3.14 is pi', 'bullet')).toEqual([])
    expect(kinds('2024. a year', 'bullet')).toEqual([])
  })
  it('none of this applies inside a code block in another language', () => {
    const out = styleLines(['```ts', '1. not a step', '---', '```'])
    expect(out[1].spans).toEqual([])
    expect(out[2].spans).toEqual([])
  })
})

describe('blockFrom', () => {
  it('returns the inside of the block, nested fences kept verbatim', () => {
    expect(blockFrom(['```text', 'a', '```diff', '- x', '```', 'b', '```', 'after'])).toEqual(['a', '```diff', '- x', '```', 'b'])
  })
  it('a simple block stops at its close', () => {
    expect(blockFrom(['```diff', '- x', '+ y', '```', 'more'])).toEqual(['- x', '+ y'])
  })
  it('an unclosed block returns everything so far', () => {
    expect(blockFrom(['```', 'a', 'b'])).toEqual(['a', 'b'])
  })
})

describe('blockText', () => {
  it('removes the common indent and trailing spaces', () => {
    expect(blockText(['    Title: x  ', '', '      - item', '    done'])).toBe('Title: x\n\n  - item\ndone')
  })
  it('handles an empty block', () => {
    expect(blockText([])).toBe('')
  })
})

describe('styleRange', () => {
  it('stays the same size however long the scrollback is', () => {
    expect(styleRange(9950, 50, 10000)).toEqual({ readFrom: 9700, from: 9900, to: 10000 })
  })

  it('follows the screen when the user has scrolled up', () => {
    expect(styleRange(1000, 50, 10000)).toEqual({ readFrom: 750, from: 950, to: 1100 })
  })

  it('never leaves the buffer', () => {
    expect(styleRange(0, 50, 20)).toEqual({ readFrom: 0, from: 0, to: 20 })
  })
})
