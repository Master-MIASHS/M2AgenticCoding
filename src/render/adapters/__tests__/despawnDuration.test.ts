import { describe, expect, it } from 'vitest'
import { ObservedDespawnDurations } from '../despawnDuration'

describe('ObservedDespawnDurations', () => {
  it('keeps the largest despawnTimer observed for each item', () => {
    const durations = new ObservedDespawnDurations()

    expect(durations.observe('a', 10)).toBe(10)
    expect(durations.observe('a', 6)).toBe(10)
    expect(durations.observe('a', 12)).toBe(12)
    expect(durations.observe('b', 3)).toBe(3)
  })

  it('starts over after forget() or clear()', () => {
    const durations = new ObservedDespawnDurations()
    durations.observe('a', 10)
    durations.observe('b', 8)

    durations.forget('a')
    expect(durations.observe('a', 4)).toBe(4)

    durations.clear()
    expect(durations.observe('b', 2)).toBe(2)
  })
})
