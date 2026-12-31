import { describe, expect, it } from 'vitest'
import { stillFollowing } from './follow'

const box = (scrollTop: number) => ({ scrollTop, scrollHeight: 1000, clientHeight: 400 })

describe('stillFollowing', () => {
  it('follows at the bottom and lets go when the reader scrolls up', () => {
    expect(stillFollowing(false, 0, box(590))).toBe(true)
    expect(stillFollowing(true, 600, box(300))).toBe(false)
  })
  it('keeps following while moving down towards the bottom, and stays let go', () => {
    expect(stillFollowing(true, 100, box(300))).toBe(true)
    expect(stillFollowing(false, 100, box(300))).toBe(false)
  })
})
