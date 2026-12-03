import { describe, expect, it } from 'vitest'
import { GROUP_NAME_COMBINATIONS, generateGroupName } from './groupNames'
import { GROUP_SLUG_RE } from './groupTemplates'

describe('generateGroupName', () => {
  it('makes adjective-noun names that are valid labels and folder slugs', () => {
    for (let i = 0; i < 200; i++) {
      const n = generateGroupName([])
      expect(n).toMatch(/^[a-z]+-[a-z]+$/)
      expect(n.length).toBeLessThanOrEqual(60)
      expect(GROUP_SLUG_RE.test(n), n).toBe(true)
    }
  })
  it('never returns a taken name, ignoring case', () => {
    const seq = [0, 0, 0, 0, 0.5, 0.5]
    let i = 0
    const rand = () => seq[i++ % seq.length]
    const first = generateGroupName([], () => 0)
    const n = generateGroupName([first.toUpperCase()], rand)
    expect(n.toLowerCase()).not.toBe(first)
  })
  it('falls back to a numbered name when every combination is taken', () => {
    const all: string[] = []
    for (let i = 0; i < GROUP_NAME_COMBINATIONS; i++) all.push(generateGroupName(all, () => (i + 0.5) / GROUP_NAME_COMBINATIONS))
    expect(new Set(all).size).toBe(all.length)
    expect(generateGroupName(all, () => 0)).toMatch(/-\d+$/)
  })
})
