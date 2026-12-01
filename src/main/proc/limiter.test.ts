import { describe, expect, it } from 'vitest'
import { createLimiter, retryTransient } from './limiter'

describe('createLimiter', () => {
  it('never runs more than max at once and finishes everything', async () => {
    const l = createLimiter(2)
    let cur = 0
    let peak = 0
    const task = async (): Promise<number> => {
      cur++
      peak = Math.max(peak, cur)
      await new Promise((r) => setTimeout(r, 5))
      cur--
      return 1
    }
    const res = await Promise.all(Array.from({ length: 10 }, () => l.run(task)))
    expect(res.length).toBe(10)
    expect(peak).toBe(2)
    expect(l.active).toBe(0)
  })
  it('keeps going after a rejection', async () => {
    const l = createLimiter(1)
    await expect(l.run(() => Promise.reject(new Error('x')))).rejects.toThrow('x')
    await expect(l.run(async () => 7)).resolves.toBe(7)
  })
})

describe('retryTransient', () => {
  const eagain = Object.assign(new Error('spawn /bin/sh EAGAIN'), { code: 'EAGAIN' })
  it('retries EAGAIN then succeeds', async () => {
    let n = 0
    const r = await retryTransient(async () => (++n < 3 ? Promise.reject(eagain) : 'ok'), 4, async () => {})
    expect(r).toBe('ok')
    expect(n).toBe(3)
  })
  it('does not retry other errors', async () => {
    let n = 0
    await expect(retryTransient(async () => { n++; throw new Error('nope') }, 4, async () => {})).rejects.toThrow('nope')
    expect(n).toBe(1)
  })
  it('gives up after the last try', async () => {
    await expect(retryTransient(() => Promise.reject(eagain), 2, async () => {})).rejects.toThrow('EAGAIN')
  })
})
