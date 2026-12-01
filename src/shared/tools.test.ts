import { describe, expect, it } from 'vitest'
import { adviceFor, parseCommandV } from './tools'

describe('parseCommandV', () => {
  it('returns the first absolute path line', () => {
    expect(parseCommandV('/opt/homebrew/bin/claude\n')).toBe('/opt/homebrew/bin/claude')
  })
  it('ignores rc-file noise before the path', () => {
    expect(parseCommandV('Welcome back!\nnvm: using node 22\n/usr/local/bin/code\n')).toBe('/usr/local/bin/code')
  })
  it('returns null for aliases, functions, builtin names and empty output', () => {
    expect(parseCommandV('')).toBeNull()
    expect(parseCommandV("alias claude='npx claude'\n")).toBeNull()
    expect(parseCommandV('claude\n')).toBeNull()
  })
})

describe('adviceFor', () => {
  it('is actionable per tool and names the editor command', () => {
    expect(adviceFor('git', 'git')).toMatch(/xcode-select/)
    expect(adviceFor('claude', 'claude')).toMatch(/Install Claude Code/)
    expect(adviceFor('editor', 'cursor')).toMatch(/"cursor".*Settings/)
  })
})
