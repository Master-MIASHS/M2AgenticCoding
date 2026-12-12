import { describe, expect, it } from 'vitest'
import { RenderClock } from './renderClock'

describe('RenderClock', () => {
  it('suit le temps de scène tant qu’il n’y a pas eu de pause', () => {
    const clock = new RenderClock()

    expect(clock.now(0)).toBe(0)
    expect(clock.now(1234)).toBe(1234)
  })

  it('reste figé pendant la pause, puis repart là où il s’était arrêté', () => {
    const clock = new RenderClock()

    clock.pause(1000)
    expect(clock.now(1000)).toBe(1000)
    expect(clock.now(6000)).toBe(1000)

    clock.resume(6000)
    expect(clock.now(6000)).toBe(1000)
    expect(clock.now(6250)).toBe(1250)
  })

  it('cumule plusieurs pauses et ignore les appels répétés', () => {
    const clock = new RenderClock()

    clock.pause(100)
    clock.pause(400) // déjà en pause : le début de la pause reste 100
    clock.resume(500)
    clock.resume(900) // déjà repris : rien ne change
    expect(clock.now(900)).toBe(500)

    clock.pause(1000)
    clock.resume(3000)
    expect(clock.now(3100)).toBe(1100 - 400)
  })

  it('ne recule jamais si le temps de scène revient en arrière pendant la pause', () => {
    const clock = new RenderClock()

    clock.pause(1000)
    clock.resume(900)
    expect(clock.now(1000)).toBe(1000)
  })
})
