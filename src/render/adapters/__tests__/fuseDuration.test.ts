import { describe, expect, it } from 'vitest'
import { ObservedFuseDurations } from '../fuseDuration'

describe('ObservedFuseDurations', () => {
  it('keeps the largest timer observed for each bomb', () => {
    const durations = new ObservedFuseDurations()

    expect(durations.observe('a', 3)).toBe(3)
    expect(durations.observe('a', 1)).toBe(3)
    expect(durations.observe('a', 5)).toBe(5)
    expect(durations.observe('b', 2)).toBe(2)
  })

  it('starts over after forget() or clear()', () => {
    const durations = new ObservedFuseDurations()
    durations.observe('a', 3)
    durations.observe('b', 3)

    durations.forget('a')
    expect(durations.observe('a', 1)).toBe(1)

    durations.clear()
    expect(durations.observe('b', 2)).toBe(2)
  })
})
