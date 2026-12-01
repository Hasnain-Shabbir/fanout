import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parseContextReport, parseTokens } from './contextReport'

const REAL = readFileSync(new URL('./__fixtures__/context-report.md', import.meta.url), 'utf8')

describe('parseTokens', () => {
  it('reads the formats Claude prints', () => {
    expect(parseTokens('604')).toBe(604)
    expect(parseTokens('13.1k')).toBe(13100)
    expect(parseTokens('10k')).toBe(10000)
    expect(parseTokens('1m')).toBe(1_000_000)
    expect(parseTokens('~170')).toBe(170)
    expect(parseTokens('< 20')).toBe(20)
    expect(parseTokens('1,234')).toBe(1234)
  })
  it('rejects anything else', () => {
    for (const s of ['', 'abc', '12x', '1.2.3k', '--']) expect(parseTokens(s)).toBeNull()
  })
})

describe('parseContextReport', () => {
  const r = parseContextReport(REAL)!
  it('reads the header', () => {
    expect(r.model).toBe('claude-sonnet-5-5')
    expect(r.used).toBe(72900)
    expect(r.window).toBe(1_000_000)
    expect(r.pct).toBe(7)
  })
  it('reads every category with tokens and share', () => {
    expect(r.categories.map((c) => c.name)).toEqual(['System prompt', 'System tools', 'MCP tools', 'MCP server instructions', 'MCP tools (deferred)', 'System tools (deferred)', 'Memory files', 'Skills', 'Messages', 'Free space', 'Autocompact buffer'])
    expect(r.categories.find((c) => c.name === 'Messages')).toEqual({ name: 'Messages', tokens: 35300, pct: 3.5 })
    expect(r.categories.find((c) => c.name === 'Free space')?.tokens).toBe(894100)
  })
  it('reads the detail tables (last column is the tokens)', () => {
    const titles = r.sections.map((s) => s.title)
    expect(titles).toEqual(expect.arrayContaining(['MCP Tools', 'Memory Files', 'Skills']))
    const mem = r.sections.find((s) => s.title === 'Memory Files')!
    expect(mem.rows[0]).toMatchObject({ name: 'CLAUDE.md', tokens: 6300 })
    expect(mem.rows[0].detail).toBe('/work/repo/CLAUDE.md · Project')
    const skills = r.sections.find((s) => s.title === 'Skills')!
    expect(skills.rows[0].tokens).toBeGreaterThan(0)
  })
  it('finds the report after noise printed by a shell startup file', () => {
    expect(parseContextReport(`Welcome back!\nnvm: using node 22\n${REAL}`)?.used).toBe(72900)
  })
  it('returns null for anything that is not a report', () => {
    for (const t of ['', 'hello', '## Context Usage\n\nnothing else', 'Error: not logged in']) expect(parseContextReport(t)).toBeNull()
  })
  it('skips junk rows and caps huge tables', () => {
    const big = `## Context Usage\n\n**Model:** m\n**Tokens:** 1k / 10k (10%)\n\n### Estimated usage by category\n\n| Category | Tokens | Percentage |\n|---|---|---|\n| A | 1k | 10% |\n| junk | ??? | ?? |\n\n### Skills\n\n| Skill | Source | Tokens |\n|---|---|---|\n${Array.from({ length: 500 }, (_, i) => `| s${i} | User | 5 |`).join('\n')}\n`
    const p = parseContextReport(big)!
    expect(p.categories).toHaveLength(1)
    expect(p.sections[0].rows).toHaveLength(300)
  })
})
