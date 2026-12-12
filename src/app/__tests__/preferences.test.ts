// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

// Avant tout import du module testé, qui lit localStorage à son chargement.
await vi.hoisted(async () => {
  const { installMemoryStorage } = await import('./memoryStorage')
  installMemoryStorage()
})

// Les préférences sont lues dans localStorage au chargement du module : on le recharge à chaque test.
async function freshModule() {
  vi.resetModules()
  return import('../preferences.svelte')
}

beforeEach(() => localStorage.clear())

describe('preferences — apparence', () => {
  it('démarre sur l’apparence classique', async () => {
    const { preferences } = await freshModule()
    expect(preferences.look).toBe('classic')
  })

  it('mémorise le choix sous la clé boom:look', async () => {
    const { setLook } = await freshModule()
    setLook('alt')
    expect(localStorage.getItem('boom:look')).toBe('alt')

    expect((await freshModule()).preferences.look).toBe('alt')
  })

  it('ignore une valeur inconnue', async () => {
    localStorage.setItem('boom:look', 'dragon')
    expect((await freshModule()).preferences.look).toBe('classic')
  })

  it('playerLooksFor : p1 garde son choix, p2 prend l’autre apparence', async () => {
    const { playerLooksFor } = await freshModule()
    expect(playerLooksFor(['p1'], 'alt')).toEqual({ p1: 'alt' })
    expect(playerLooksFor(['p1', 'p2'], 'alt')).toEqual({ p1: 'alt', p2: 'classic' })
    expect(playerLooksFor(['p1', 'p2'], 'classic')).toEqual({ p1: 'classic', p2: 'alt' })
  })
})

describe('preferences — vitesse du joueur', () => {
  it('démarre en vitesse normale', async () => {
    const { preferences } = await freshModule()
    expect(preferences.playerSpeed).toBe('normal')
  })

  it('mémorise la vitesse choisie', async () => {
    const { setPlayerSpeed } = await freshModule()
    setPlayerSpeed('slow')
    expect((await freshModule()).preferences.playerSpeed).toBe('slow')
  })

  it('ignore une valeur inconnue', async () => {
    localStorage.setItem('boom:player-speed', 'turbo')
    expect((await freshModule()).preferences.playerSpeed).toBe('normal')
  })

  it('moveDelayFor : « réduite » allonge le délai entre deux pas de SLOW_MOVE_FACTOR (~1,5)', async () => {
    const { moveDelayFor, SLOW_MOVE_FACTOR } = await freshModule()
    expect(SLOW_MOVE_FACTOR).toBe(1.5)
    expect(moveDelayFor(150, 'normal')).toBe(150)
    expect(moveDelayFor(150, 'slow')).toBe(225)
  })
})
