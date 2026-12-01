import { describe, expect, it } from 'vitest'
import { buildGrid, isDeferred } from './contextGrid'

const cat = (name: string, tokens: number) => ({ name, tokens, pct: 0 })
const REAL = [cat('System prompt', 3900), cat('System tools', 13700), cat('MCP tools', 604), cat('MCP server instructions', 1700), cat('MCP tools (deferred)', 13200), cat('System tools (deferred)', 22800), cat('Memory files', 7800), cat('Skills', 10000), cat('Messages', 35300), cat('Free space', 894100), cat('Autocompact buffer', 33000)]

describe('buildGrid', () => {
  const cells = buildGrid(REAL, 1_000_000)
  const count = (f: (c: (typeof cells)[number]) => boolean) => cells.filter(f).length
  it('always fills the whole grid', () => {
    expect(cells).toHaveLength(200)
  })
  it('gives each category cells in proportion (1 cell = 5k tokens here)', () => {
    expect(count((c) => c.kind === 'used' && c.category === 'Messages')).toBe(7)
    expect(count((c) => c.kind === 'used' && c.category === 'System tools')).toBe(3)
  })
  it('shows even a tiny category as one partial cell', () => {
    const mcp = cells.filter((c) => c.kind === 'used' && c.category === 'MCP tools')
    expect(mcp).toHaveLength(1)
    expect(mcp[0]).toMatchObject({ partial: true })
  })
  it('puts deferred tools nowhere, free space in the middle and the buffer at the end', () => {
    expect(cells.some((c) => c.kind === 'used' && isDeferred(c.category))).toBe(false)
    expect(cells[cells.length - 1].kind).toBe('buffer')
    expect(count((c) => c.kind === 'buffer')).toBe(7)
    const firstFree = cells.findIndex((c) => c.kind === 'free')
    expect(cells.slice(0, firstFree).every((c) => c.kind === 'used')).toBe(true)
  })
  it('never overflows when the context is nearly full', () => {
    const full = buildGrid([cat('Messages', 990_000), cat('Skills', 50_000), cat('Free space', 0), cat('Autocompact buffer', 33_000)], 1_000_000)
    expect(full).toHaveLength(200)
    expect(full[199].kind).toBe('buffer')
  })
  it('handles a report with no free space or buffer lines', () => {
    expect(buildGrid([cat('Messages', 1000)], 10_000)).toHaveLength(200)
  })
})
