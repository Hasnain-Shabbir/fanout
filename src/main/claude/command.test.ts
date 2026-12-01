import { describe, expect, it } from 'vitest'
import { buildClaudeCommand, buildPostCreateInput } from './command'

describe('buildPostCreateInput', () => {
  it('types the command as-is plus CR (it is shell code the user wrote and saw in the dialog)', () => {
    expect(buildPostCreateInput('pnpm install && echo "it works"')).toBe('pnpm install && echo "it works"\r')
  })
  it('refuses anything that could run more than what was displayed', () => {
    for (const bad of ['a\nb', 'a\rb', 'a\u0000', '', '   ']) expect(() => buildPostCreateInput(bad)).toThrow()
  })
})

describe('buildClaudeCommand with a new session id', () => {
  const id = '11111111-1111-4111-8111-111111111111'
  it('starts the conversation under that id', () => {
    expect(buildClaudeCommand(['--model', 'x'], { mode: 'new' }, [], id)).toBe(`exec claude '--model' 'x' '--session-id' '${id}'\r`)
    expect(buildClaudeCommand([], undefined, [], id)).toContain(`'--session-id' '${id}'`)
  })
  it('refuses anything that is not a UUID, or a resume/continue launch', () => {
    expect(() => buildClaudeCommand([], { mode: 'new' }, [], "x'; rm -rf ~; '")).toThrow('Invalid session id')
    expect(() => buildClaudeCommand([], { mode: 'continue' }, [], id)).toThrow('Invalid session id')
    expect(() => buildClaudeCommand([], { mode: 'resume', id }, [], id)).toThrow('Invalid session id')
  })
  it('is unchanged without one', () => {
    expect(buildClaudeCommand([])).toBe('exec claude\r')
  })
})
