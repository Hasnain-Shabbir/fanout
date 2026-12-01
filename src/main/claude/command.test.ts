import { describe, expect, it } from 'vitest'
import { buildPostCreateInput } from './command'

describe('buildPostCreateInput', () => {
  it('types the command as-is plus CR (it is shell code the user wrote and saw in the dialog)', () => {
    expect(buildPostCreateInput('pnpm install && echo "it works"')).toBe('pnpm install && echo "it works"\r')
  })
  it('refuses anything that could run more than what was displayed', () => {
    for (const bad of ['a\nb', 'a\rb', 'a\u0000', '', '   ']) expect(() => buildPostCreateInput(bad)).toThrow()
  })
})
