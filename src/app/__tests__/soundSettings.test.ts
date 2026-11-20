// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

// Avant tout import du module testé, qui lit localStorage à son chargement.
await vi.hoisted(async () => {
  const { installMemoryStorage } = await import('./memoryStorage')
  installMemoryStorage()
})

const KEY = 'boom:sound'

// L'état est lu dans localStorage au chargement du module : on le recharge à chaque test.
async function freshModule() {
  vi.resetModules()
  return import('../soundSettings.svelte')
}

beforeEach(() => localStorage.clear())

describe('soundSettings', () => {
  it('démarre à 80 % sans réglage enregistré', async () => {
    const { sound } = await freshModule()
    expect(sound).toEqual({ volume: 0.8, muted: false })
  })

  it('relit les réglages enregistrés', async () => {
    localStorage.setItem(KEY, JSON.stringify({ volume: 0.3, muted: true }))
    const { sound } = await freshModule()
    expect(sound).toEqual({ volume: 0.3, muted: true })
  })

  it('ignore un contenu illisible ou hors bornes', async () => {
    localStorage.setItem(KEY, '{pas du json')
    expect((await freshModule()).sound.volume).toBe(0.8)

    localStorage.setItem(KEY, JSON.stringify({ volume: 7 }))
    expect((await freshModule()).sound.volume).toBe(1)
  })

  it('enregistre chaque changement', async () => {
    const { sound, setVolume, toggleMuted } = await freshModule()
    setVolume(0.45)
    toggleMuted()
    expect(sound).toEqual({ volume: 0.45, muted: true })
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({ volume: 0.45, muted: true })
  })

  it('monter le volume réactive le son, le baisser à 0 ne le réactive pas', async () => {
    const { sound, setVolume, toggleMuted } = await freshModule()
    toggleMuted()
    setVolume(0)
    expect(sound.muted).toBe(true)
    setVolume(0.5)
    expect(sound.muted).toBe(false)
  })
})
