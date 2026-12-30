import { describe, expect, it } from 'vitest'
import { parseEnv } from './shellEnv'

describe('parseEnv', () => {
  it('skips startup noise and keeps values with = and newlines', () => {
    expect(parseEnv('welcome!\n__FANOUT_ENV__PATH=/bin\0A=b=c\0M=1\n2\0')).toEqual({ PATH: '/bin', A: 'b=c', M: '1\n2' })
  })
  it('refuses output without the marker or a PATH', () => {
    expect(parseEnv('PATH=/bin\0')).toBeNull()
    expect(parseEnv('__FANOUT_ENV__HOME=/x\0')).toBeNull()
  })
})
