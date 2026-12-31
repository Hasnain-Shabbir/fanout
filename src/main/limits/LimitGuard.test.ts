import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LimitGuard, type LimitSession } from './LimitGuard'

const usage = (percent: number) => ({ rate_limits_available: true, rate_limits: { five_hour: { utilization: percent, resets_at: new Date(Date.now() + 3600_000).toISOString() } } })
const session: LimitSession = { id: 'a', account: 'Work', label: 'api / fix' }

function make(percent: { value: number }, stop = true) {
  const world = { working: [] as LimitSession[], reads: 0, interrupted: [] as string[], alerts: [] as string[][] }
  const guard = new LimitGuard({
    read: async () => {
      world.reads++
      return usage(percent.value)
    },
    working: () => world.working,
    interrupt: (id) => world.interrupted.push(id),
    stopEnabled: () => stop,
    alert: (_a, _b, stopped) => world.alerts.push([...stopped]),
    onState: () => {}
  })
  return { guard, world }
}
const settle = () => vi.advanceTimersByTimeAsync(0)

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('LimitGuard', () => {
  it('reads only while something works', async () => {
    const { guard, world } = make({ value: 10 })
    guard.update()
    await vi.advanceTimersByTimeAsync(300_000)
    expect(world.reads).toBe(0)
    world.working = [session]
    guard.update()
    await vi.advanceTimersByTimeAsync(121_000)
    expect(world.reads).toBe(3)
    world.working = []
    guard.update()
    await vi.advanceTimersByTimeAsync(300_000)
    expect(world.reads).toBe(3)
  })

  it('interrupts once and says which sessions, when the limit fills up', async () => {
    const percent = { value: 50 }
    const { guard, world } = make(percent)
    world.working = [session]
    guard.update()
    await settle()
    expect(world.interrupted).toEqual([])
    percent.value = 99
    await vi.advanceTimersByTimeAsync(61_000)
    expect(world.interrupted[0]).toBe('a')
    expect(world.alerts).toEqual([['api / fix']])
    const sent = world.interrupted.length
    guard.update()
    expect(world.interrupted).toHaveLength(sent)
  })

  it('stops a new session at once while blocked, without reading again', async () => {
    const { guard, world } = make({ value: 100 })
    await guard.refresh('Work')
    const reads = world.reads
    world.working = [session]
    guard.update()
    expect(world.interrupted).toEqual(['a'])
    expect(world.reads).toBe(reads)
  })

  it('leaves sessions alone after "continue", and when stopping is off only alerts', async () => {
    const on = make({ value: 100 })
    await on.guard.refresh('Work')
    on.guard.continue('Work')
    on.world.working = [session]
    on.guard.update()
    expect(on.world.interrupted).toEqual([])
    const off = make({ value: 100 }, false)
    off.world.working = [session]
    off.guard.update()
    await settle()
    expect(off.world.interrupted).toEqual([])
    expect(off.world.alerts).toEqual([[]])
  })

  it('keeps a block when a later check fails', async () => {
    let fail = false
    const interrupted: string[] = []
    let working: LimitSession[] = []
    const guard = new LimitGuard({
      read: async () => {
        if (fail) throw new Error('offline')
        return usage(100)
      },
      working: () => working,
      interrupt: (id) => interrupted.push(id),
      stopEnabled: () => true,
      alert: () => {},
      onState: () => {}
    })
    await guard.refresh('Work')
    fail = true
    await vi.advanceTimersByTimeAsync(61_000)
    expect((await guard.refresh('Work')).Work).toMatchObject({ failed: true, blocked: { window: 'session' } })
    working = [session]
    guard.update()
    expect(interrupted).toEqual(['a'])
    guard.dispose()
  })
})
