/**
 * Coalesces pty output per terminal so the renderer gets one IPC message per frame instead of one per read.
 * Pure (timer injected) so it is testable. Never inspects or logs the data.
 */
export interface Batcher {
  push(id: string, data: string): void
  /** Flush one terminal now (call before sending its exit so output is never reordered after it). */
  flush(id: string): void
  dispose(): void
}

export function createBatcher(
  emit: (id: string, data: string) => void,
  opts: { delayMs?: number; maxBytes?: number; schedule?: (fn: () => void, ms: number) => unknown; cancel?: (h: unknown) => void } = {}
): Batcher {
  const delayMs = opts.delayMs ?? 8
  const maxBytes = opts.maxBytes ?? 64 * 1024
  const schedule = opts.schedule ?? ((fn, ms) => setTimeout(fn, ms))
  const cancel = opts.cancel ?? ((h) => clearTimeout(h as NodeJS.Timeout))
  const pending = new Map<string, { chunks: string[]; size: number; handle: unknown }>()

  const flush = (id: string): void => {
    const p = pending.get(id)
    if (!p) return
    pending.delete(id)
    cancel(p.handle)
    emit(id, p.chunks.join(''))
  }

  return {
    push(id, data) {
      let p = pending.get(id)
      if (!p) {
        p = { chunks: [], size: 0, handle: undefined }
        pending.set(id, p)
        p.handle = schedule(() => flush(id), delayMs)
      }
      p.chunks.push(data)
      p.size += data.length
      if (p.size >= maxBytes) flush(id)
    },
    flush,
    dispose() {
      for (const id of [...pending.keys()]) flush(id)
    }
  }
}
