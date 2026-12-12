import { describe, expect, it } from 'vitest'
import { BLINK_HZ, BLINK_LOW_ALPHA, blinkAlpha, clamp01, interpolate } from './animationMath'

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

describe('blinkAlpha', () => {
  it('alternates between opaque and faint about 8 times per second', () => {
    expect(BLINK_HZ).toBe(8)
    const period = 1000 / BLINK_HZ

    expect(blinkAlpha(0)).toBe(BLINK_LOW_ALPHA)
    expect(blinkAlpha(period / 2)).toBe(1)
    expect(blinkAlpha(period)).toBe(BLINK_LOW_ALPHA)
    expect(blinkAlpha(period * 1.5 + 1)).toBe(1)
    expect(BLINK_LOW_ALPHA).toBeGreaterThan(0)
    expect(BLINK_LOW_ALPHA).toBeLessThan(1)
  })
})
