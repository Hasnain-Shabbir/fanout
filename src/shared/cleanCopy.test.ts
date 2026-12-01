import { describe, expect, it } from 'vitest'
import { cleanCopy } from './cleanCopy'

describe('cleanCopy', () => {
  it('removes the common indent and trailing spaces', () => {
    expect(cleanCopy('  Title here   \n\n  Body line\n')).toBe('Title here\n\nBody line')
  })

  it('strips the response bullet on the first line', () => {
    expect(cleanCopy('● Fix the CSV import\n  details')).toBe('Fix the CSV import\ndetails')
  })

  it('removes box borders and side bars', () => {
    const t = '╭────────────╮\n│ Title      │\n│ Body text  │\n╰────────────╯'
    expect(cleanCopy(t)).toBe('Title\nBody text')
  })

  it('unwraps a paragraph that was cut at the terminal width', () => {
    const t = [
      '  This change reworks the CSV import so that column mapping is explicit and the',
      '  failed rows can be downloaded as a CSV after the import finishes running.',
      '',
      '  Second paragraph.'
    ].join('\n')
    expect(cleanCopy(t)).toBe('This change reworks the CSV import so that column mapping is explicit and the failed rows can be downloaded as a CSV after the import finishes running.\n\nSecond paragraph.')
  })

  it('does not join short lines the author broke on purpose', () => {
    const t = '  Line one\n  Line two\n  Line three that is quite a lot longer than the others on purpose ok'
    expect(cleanCopy(t)).toBe('Line one\nLine two\nLine three that is quite a lot longer than the others on purpose ok')
  })

  it('keeps list items and headings separate', () => {
    const t = [
      '  ## Summary',
      '  - Adds the column mapping step to the CSV import flow so users can map every one',
      '  - Adds a downloadable failed-rows CSV with the reason listed for each skipped one',
      '  - [x] No secrets in the diff'
    ].join('\n')
    expect(cleanCopy(t).split('\n')).toHaveLength(4)
  })

  it('joins a wrapped list item continuation', () => {
    const t = ['  - Adds the column mapping step to the CSV import flow so users can map every', '    column themselves.', '  - Next'].join('\n')
    expect(cleanCopy(t)).toBe('- Adds the column mapping step to the CSV import flow so users can map every column themselves.\n- Next')
  })

  it('leaves code fences untouched', () => {
    const t = ['  Run this long command that is wide enough to look like it was wrapped by the terminal:', '  ```', '  npm run build --workspace=app --if-present -- --mode production --verbose', '  npm test', '  ```'].join('\n')
    expect(cleanCopy(t)).toBe(['Run this long command that is wide enough to look like it was wrapped by the terminal:', '```', 'npm run build --workspace=app --if-present -- --mode production --verbose', 'npm test', '```'].join('\n'))
  })

  it('returns empty for blank input', () => {
    expect(cleanCopy('  \n \n')).toBe('')
  })
})
