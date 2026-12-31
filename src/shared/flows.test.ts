import { describe, expect, it } from 'vitest'
import { flowPrompt, parseFlowAnswer, sanitizeFlows, sanitizeSavedFlows, sendsDiff, viewFlows } from './flows'

const step = (path: string, extra: object = {}) => ({ path, title: 't', what: 'w', input: 'i', output: 'o', ...extra })
const patch = (body: string) => `diff --git a/x b/x\n--- a/x\n+++ b/x\n@@ -1 +1 @@ def create\n${body}`

describe('flow prompt', () => {
  it('sends hunks without the file header', () => {
    const p = flowPrompt([{ path: 'a.rb', status: 'M', patch: patch('+x = 1') }])
    expect(p).toContain('### a.rb [M]\n@@ -1 +1 @@ def create\n+x = 1')
    expect(p).not.toContain('diff --git')
  })
  it('never sends the content of secrets or lock files', () => {
    for (const path of ['.env', 'config/.env.local', 'certs/server.key', 'config/credentials.yml.enc', 'package-lock.json']) {
      expect(sendsDiff(path)).toBe(false)
      expect(flowPrompt([{ path, status: 'M', patch: patch('+TOKEN=abc') }])).not.toContain('TOKEN')
    }
    expect(sendsDiff('src/environment.ts')).toBe(true)
  })
  it('stays bounded however large the change is', () => {
    const files = Array.from({ length: 400 }, (_, i) => ({ path: `f${i}.ts`, status: 'M', patch: patch(`+${'x'.repeat(5000)}`) }))
    const p = flowPrompt(files)
    expect(p.length).toBeLessThan(75_000)
    expect(p).toContain('(cut)')
    expect(p).toContain('100 more changed files')
  })
})

describe('flows from Claude', () => {
  it('keeps only changed paths, once per flow, and drops empty flows', () => {
    const flows = sanitizeFlows([{ title: 'Add', steps: [step('a.ts'), step('made-up.ts'), step('a.ts')] }, { title: 'Empty', steps: [step('nope')] }], (p) => p === 'a.ts')
    expect(flows).toEqual([{ title: 'Add', steps: [step('a.ts')] }])
  })
  it('flattens control characters and survives junk', () => {
    expect(sanitizeFlows([{ title: 'a\nb\u001b[31m', steps: [step('a')] }], () => true)[0].title).toBe('a b [31m')
    expect(sanitizeFlows('nope', () => true)).toEqual([])
    expect(sanitizeFlows([null, { steps: 5 }], () => true)).toEqual([])
  })
  it('lists every changed file that is in no flow, and says when the code moved on', () => {
    const saved = { key: 'k1', tokens: 5, flows: [{ title: 'Add', steps: [step('a'), step('gone')] }] }
    expect(viewFlows(saved, ['a', 'b'], 'k1')).toMatchObject({ other: ['b'], stale: false })
    expect(viewFlows(saved, ['a', 'b'], 'k2')).toMatchObject({ stale: true })
  })
  it('reads the saved flows defensively', () => {
    expect(sanitizeSavedFlows({ w: { key: 'k', tokens: 1, flows: [] }, bad: 3 })).toEqual({ w: { key: 'k', tokens: 1, flows: [] } })
    expect(sanitizeSavedFlows(null)).toEqual({})
  })
  it('reads the answer and counts tokens across models', () => {
    const answer = JSON.stringify({ is_error: false, structured_output: { flows: [] }, modelUsage: { a: { inputTokens: 10, outputTokens: 5 }, b: { cacheCreationInputTokens: 100, cacheReadInputTokens: 1 } } })
    expect(parseFlowAnswer(`motd\n${answer}\n`)).toEqual({ flows: [], tokens: 116 })
    expect(() => parseFlowAnswer('{"is_error":true,"result":"Not logged in"}')).toThrow('Not logged in')
    expect(() => parseFlowAnswer('garbage')).toThrow()
  })
})
