import { describe, expect, it } from 'vitest'
import { clamp01, interpolate } from './animationMath'

describe('animationMath', () => {
  it('clamps values between 0 and 1', () => {
    expect(clamp01(-0.5)).toBe(0)
    expect(clamp01(0.25)).toBe(0.25)
    expect(clamp01(1.5)).toBe(1)
  })

  it('interpolates linearly and clamps the progress', () => {
    expect(interpolate(420, 120, 0)).toBe(420)
    expect(interpolate(420, 120, 0.5)).toBe(270)
    expect(interpolate(420, 120, 1)).toBe(120)
    expect(interpolate(420, 120, -1)).toBe(420)
    expect(interpolate(420, 120, 2)).toBe(120)
  })
})
