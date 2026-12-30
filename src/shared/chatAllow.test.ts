import { describe, expect, it } from 'vitest'
import { emptyAllow, mergeAllow, offerAllow, removeAllow, sanitizeAllow } from './chatAllow'

const rule = (toolName: string, ruleContent?: string) => ({ type: 'addRules', behavior: 'allow', destination: 'localSettings', rules: [{ toolName, ruleContent }] })
const acceptEdits = { type: 'setMode', mode: 'acceptEdits' }
const bash = (command: string, suggestions: object[] = []) => offerAllow('Bash', { command }, suggestions as never, '/w')

describe('offerAllow', () => {
  it('names a command pattern', () => {
    expect(bash('npm test', [rule('Bash', 'npm test *')])).toMatchObject({ label: 'Always allow npm test …', add: { rules: ['Bash(npm test *)'], commands: ['npm test'] } })
  })
  it('offers the exact command when Claude suggests no rule', () => {
    expect(bash('echo "$(date)"')).toMatchObject({ label: 'Always allow this exact command', add: { rules: [], commands: ['echo "$(date)"'] } })
  })
  it('never turns a command with its own * into a rule', () => {
    expect(bash('rm *.log', [rule('Bash', 'rm *.log')])?.add.rules).toEqual([])
  })
  it('does not allow all edits because one command asked for it', () => {
    const o = bash('mkdir one', [rule('Bash', 'mkdir one *'), { type: 'addDirectories', directories: ['/w'] }, acceptEdits])
    expect(o?.add).toMatchObject({ edits: false, folders: [] })
  })
  it('says so when a file edit turns on all edits, and names an outside folder', () => {
    const o = offerAllow('Write', {}, [acceptEdits, { type: 'addDirectories', directories: ['/other', '/other'] }], '/w')
    expect(o).toMatchObject({ label: 'Always allow all file edits and folder /other', add: { edits: true, folders: ['/other'] } })
  })
  it('words reading, fetching and searching', () => {
    expect(offerAllow('Read', {}, [rule('Read', '//other/**')], '/w')?.label).toBe('Always allow reading /other')
    expect(offerAllow('WebFetch', {}, [rule('WebFetch', 'domain:example.com')], '/w')?.label).toBe('Always allow fetching from example.com')
    expect(offerAllow('WebSearch', {}, [rule('WebSearch')], '/w')?.label).toBe('Always allow web search')
  })
  it('offers nothing without something to remember, or for a deny rule', () => {
    expect(offerAllow('Write', {}, [], '/w')).toBeNull()
    expect(offerAllow('Write', {}, [{ ...rule('Write'), behavior: 'deny' }], '/w')).toBeNull()
    expect(bash('x'.repeat(3000))).toBeNull()
  })
})

describe('saved list', () => {
  it('drops junk from a hand-edited config', () => {
    expect(sanitizeAllow({ rules: ['a', 'a', 5, ''], folders: ['relative', '/ok'], edits: 'yes' })).toEqual({ rules: ['a'], commands: [], folders: ['/ok'], edits: false })
  })
  it('merges and removes', () => {
    const a = mergeAllow(emptyAllow(), { rules: ['r'], commands: ['c'], folders: [], edits: true })
    expect(removeAllow(removeAllow(a, 'commands', 'c'), 'edits', '')).toEqual({ rules: ['r'], commands: [], folders: [], edits: false })
  })
})
