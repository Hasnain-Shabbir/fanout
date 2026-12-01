import { describe, expect, it } from 'vitest'
import { killWithEscalation, shutdownAll } from './killer'

describe('killWithEscalation', () => {
  const make = (exitedAfterHup: boolean) => {
    const log: string[] = []
    let exited = false
    const timers: Array<{ fn: () => void; ms: number }> = []
    return {
      log,
      timers,
      deps: {
        hup: () => {
          log.push('hup')
          if (exitedAfterHup) exited = true
        },
        sigkill: () => log.push('sigkill'),
        exited: () => exited,
        schedule: (fn: () => void, ms: number) => timers.push({ fn, ms })
      }
    }
  }

  it('sends SIGHUP first and only escalates if the child is still alive after the grace period', () => {
    const m = make(false)
    killWithEscalation(m.deps, 700)
    expect(m.log).toEqual(['hup'])
    expect(m.timers[0].ms).toBe(700)
    m.timers[0].fn()
    expect(m.log).toEqual(['hup', 'sigkill'])
  })

  it('does not SIGKILL a child that already exited (no pid reuse hazard)', () => {
    const m = make(true)
    killWithEscalation(m.deps)
    m.timers[0].fn()
    expect(m.log).toEqual(['hup'])
  })
})

describe('shutdownAll', () => {
  const sim = (diesOnHup: number, diesOnKill: number) => {
    let alive = diesOnHup + diesOnKill
    const log: string[] = []
    let slept = 0
    return {
      log,
      slept: () => slept,
      deps: {
        alive: () => alive,
        killAll: () => {
          log.push('hup')
          alive -= diesOnHup
        },
        sigkillAll: () => {
          log.push('sigkill')
          alive = 0
        },
        sleep: async (ms: number) => void (slept += ms)
      }
    }
  }

  it('nothing alive: returns immediately without signalling', async () => {
    const s = sim(0, 0)
    expect(await shutdownAll(s.deps)).toEqual({ outcome: 'clean', remaining: 0 })
    expect(s.log).toEqual([])
  })

  it('everyone exits on SIGHUP: no SIGKILL', async () => {
    const s = sim(3, 0)
    expect((await shutdownAll(s.deps)).outcome).toBe('clean')
    expect(s.log).toEqual(['hup'])
  })

  it('a straggler that ignores SIGHUP is SIGKILLed after the grace and the wait is bounded', async () => {
    const s = sim(2, 1)
    const r = await shutdownAll(s.deps, { graceMs: 1200, killMs: 800, pollMs: 25 })
    expect(r.outcome).toBe('killed')
    expect(s.log).toEqual(['hup', 'sigkill'])
    expect(s.slept()).toBeLessThanOrEqual(1200 + 25)
  })

  it('a child that cannot be killed does not block forever: resolves with timeout after the bounded wait', async () => {
    let slept = 0
    const r = await shutdownAll({ alive: () => 1, killAll: () => undefined, sigkillAll: () => undefined, sleep: async (ms) => void (slept += ms) }, { graceMs: 100, killMs: 50, pollMs: 25 })
    expect(r).toEqual({ outcome: 'timeout', remaining: 1 })
    expect(slept).toBe(150)
  })
})
