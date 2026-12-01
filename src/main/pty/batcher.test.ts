import { describe, expect, it } from 'vitest'
import { createBatcher } from './batcher'

function setup(maxBytes = 1024) {
  const out: [string, string][] = []
  const timers: { fn: () => void; live: boolean }[] = []
  const b = createBatcher((id, d) => out.push([id, d]), {
    maxBytes,
    schedule: (fn) => {
      const t = { fn, live: true }
      timers.push(t)
      return t
    },
    cancel: (h) => {
      ;(h as { live: boolean }).live = false
    }
  })
  const tick = () => timers.splice(0).forEach((t) => t.live && t.fn())
  return { b, out, tick }
}

describe('createBatcher', () => {
  it('joins chunks for one terminal into one emit', () => {
    const { b, out, tick } = setup()
    b.push('a', 'he')
    b.push('a', 'llo')
    expect(out).toEqual([])
    tick()
    expect(out).toEqual([['a', 'hello']])
  })

  it('keeps terminals separate', () => {
    const { b, out, tick } = setup()
    b.push('a', '1')
    b.push('b', '2')
    tick()
    expect(out).toEqual([['a', '1'], ['b', '2']])
  })

  it('flushes immediately past the size cap', () => {
    const { b, out } = setup(4)
    b.push('a', 'abcde')
    expect(out).toEqual([['a', 'abcde']])
  })

  it('flush(id) emits pending data once and the timer does not re-emit', () => {
    const { b, out, tick } = setup()
    b.push('a', 'x')
    b.flush('a')
    tick()
    expect(out).toEqual([['a', 'x']])
  })

  it('dispose flushes everything', () => {
    const { b, out } = setup()
    b.push('a', '1')
    b.push('b', '2')
    b.dispose()
    expect(out).toHaveLength(2)
  })
})
