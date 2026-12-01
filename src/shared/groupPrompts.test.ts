import { describe, expect, it } from 'vitest'
import { OTHER_ACTIONS, SELF_ACTIONS, buildGroupPrompt, groupLaunchArgs, isPromptAction } from './groupPrompts'

const DIR = '/data/groups/f01-auth'

describe('groupLaunchArgs', () => {
  it('gives the session the group folder and only that, plus a one-line role pointer', () => {
    const a = groupLaunchArgs(DIR, 'F01 Auth', 'Frontend')
    expect(a.slice(0, 3)).toEqual(['--add-dir', DIR, '--append-system-prompt'])
    expect(a).toHaveLength(4)
    expect(a.filter((x) => x === '--add-dir')).toHaveLength(1)
    expect(a[3]).toContain('Frontend side')
    expect(a[3]).toContain(`${DIR}/GROUP.md`)
    expect(a[3]).toContain('scope/SCOPE-INDEX.md')
    expect(a[3]).not.toMatch(/[\r\n]/)
  })
  it('the pointer is small (it is added to every session in the group)', () => {
    expect(groupLaunchArgs(DIR, 'F01 Auth', 'Backend')[3].length / 4).toBeLessThan(120)
  })
  it('a name with quotes or newlines cannot break the line', () => {
    const p = groupLaunchArgs(DIR, 'a "b"\nc', 'FE')[3]
    expect(p).not.toMatch(/[\r\n]/)
  })
})

describe('buildGroupPrompt', () => {
  const base = { dir: DIR, groupName: 'F01 Auth', fromRole: 'Frontend', toRole: 'Backend' }
  it('every action yields one line that points at group files and never contains file contents', () => {
    for (const action of [...SELF_ACTIONS, ...OTHER_ACTIONS]) {
      const t = buildGroupPrompt({ ...base, action, toRole: SELF_ACTIONS.includes(action) ? 'Frontend' : 'Backend' })
      expect(t, action).not.toMatch(/[\r\n]/)
      expect(t, action).toContain(DIR)
      expect(t.length, action).toBeLessThan(700)
    }
  })
  it('"tell" and "handoff" address the other side and name both roles', () => {
    const tell = buildGroupPrompt({ ...base, action: 'tell' })
    expect(tell).toContain('You are the Backend side')
    expect(tell).toContain('Frontend side')
    expect(tell).toContain('ask me before changing anything')
    const h = buildGroupPrompt({ ...base, action: 'handoff' })
    expect(h).toContain('The Frontend side has finished')
    expect(h).toContain('(Backend)')
  })
  it('"record" actions write the right file and log with the sender role', () => {
    expect(buildGroupPrompt({ ...base, toRole: 'Frontend', action: 'implemented' })).toContain(`${DIR}/IMPLEMENTED.md`)
    expect(buildGroupPrompt({ ...base, fromRole: 'Backend', toRole: 'Backend', action: 'contract' })).toContain('[Backend]')
    expect(buildGroupPrompt({ ...base, action: 'decision' })).toContain(`${DIR}/decisions/`)
    expect(buildGroupPrompt({ ...base, action: 'brief' })).toContain(`${DIR}/BRIEF.md`)
  })
  it('isPromptAction accepts only the known actions', () => {
    expect(isPromptAction('tell')).toBe(true)
    for (const bad of ['', 'rm -rf', 5, null, 'TELL']) expect(isPromptAction(bad)).toBe(false)
  })
})
