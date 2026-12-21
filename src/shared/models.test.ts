import { describe, expect, it } from 'vitest'
import { buildClaudeCommand } from '../main/claude/command'
import { modelArgs, modelLabel, validateModel } from './models'

describe('validateModel', () => {
  it.each(['opus', 'sonnet', 'haiku', 'claude-opus-5-5', 'sonnet[1m]', 'claude-sonnet-5-5'])('accepts %s', (m) => {
    expect(validateModel(m)).toEqual({ ok: true, value: m })
  })
  it.each(['-p', '--model', 'opus; rm -rf ~', 'a b', '$(x)', 'x'.repeat(81), 'op\nus'])('rejects %j', (m) => {
    expect(validateModel(m).ok).toBe(false)
  })
  it('treats empty as no choice', () => {
    expect(validateModel('')).toEqual({ ok: true, value: undefined })
    expect(validateModel('  ')).toEqual({ ok: true, value: undefined })
    expect(validateModel(undefined)).toEqual({ ok: true, value: undefined })
    expect(validateModel(3).ok).toBe(false)
  })
})

describe('modelArgs', () => {
  it('the one-off choice wins over the project default', () => {
    expect(modelArgs('haiku', 'opus')).toEqual(['--model', 'haiku'])
    expect(modelArgs(undefined, 'opus')).toEqual(['--model', 'opus'])
    expect(modelArgs()).toEqual([])
  })
  it('ends up as one quoted argument in the launch line', () => {
    expect(buildClaudeCommand([...['--verbose'], ...modelArgs('sonnet[1m]')])).toBe("exec claude '--verbose' '--model' 'sonnet[1m]'\r")
  })
  it('labels aliases nicely and keeps ids as they are', () => {
    expect(modelLabel('opus')).toBe('Opus')
    expect(modelLabel('claude-opus-5-5')).toBe('claude-opus-5-5')
  })
})
