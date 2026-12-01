import type { ContextCategory } from '@shared/contextReport'

/** The cell grid of Claude's own /context: every cell is an equal slice of the window; used categories fill it in order, free space follows, the autocompact buffer sits at the end. Pure. */
export type Cell = { kind: 'used'; category: string; partial: boolean } | { kind: 'free' } | { kind: 'buffer' }

export const GRID_COLS = 20
export const GRID_ROWS = 10

export const isDeferred = (name: string) => /\(deferred\)$/.test(name)
const isFree = (name: string) => /^free space$/i.test(name)
const isBuffer = (name: string) => /^autocompact buffer$/i.test(name)

export function buildGrid(categories: readonly ContextCategory[], window: number, cols = GRID_COLS, rows = GRID_ROWS): Cell[] {
  const total = cols * rows
  const perCell = window / total
  const cells: Cell[] = []
  const buffer = categories.find((c) => isBuffer(c.name))
  const bufferCells = buffer && buffer.tokens > 0 ? Math.min(total, Math.max(1, Math.round(buffer.tokens / perCell))) : 0

  // Deferred tools are not loaded into the context, so they take no cells.
  for (const c of categories) {
    if (isFree(c.name) || isBuffer(c.name) || isDeferred(c.name) || c.tokens <= 0) continue
    const room = total - bufferCells - cells.length
    if (room <= 0) break
    const exact = c.tokens / perCell
    const n = Math.min(room, Math.max(1, Math.round(exact)))
    for (let i = 0; i < n; i++) cells.push({ kind: 'used', category: c.name, partial: exact < 1 || (i === n - 1 && exact - Math.floor(exact) > 0.15 && exact - Math.floor(exact) < 0.6) })
  }
  while (cells.length < total - bufferCells) cells.push({ kind: 'free' })
  for (let i = 0; i < bufferCells; i++) cells.push({ kind: 'buffer' })
  return cells
}
