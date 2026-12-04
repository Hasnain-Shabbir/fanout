const MIN = 2
const MAX = 1000

/** Terminal size from the renderer: whole numbers in range, otherwise null (never passed on to node-pty). */
export function validDims(cols: unknown, rows: unknown): { cols: number; rows: number } | null {
  const ok = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= MIN && n <= MAX
  return ok(cols) && ok(rows) ? { cols, rows } : null
}
