// Exemple de test d'un bot "à injection de dépendances" (bomberBot / sprinterBot).
//
// Principe : le bot n'implémente aucune fonction, il ne fait que les appeler.
// On lui donne donc de FAUSSES fonctions (des espions) et on vérifie
// lesquelles il appelle, et dans quel état il se met.

import { describe, expect, it, vi } from 'vitest'
import { BOMBER_STATS, isHurtByExplosion, updateBomber } from '../strategies/bomberBot'
import type { Bomber, BomberDeps } from '../strategies/bomberBot'

/** Un Bomber neuf, avec les stats de la fiche. */
function makeBomber(overrides: Partial<Bomber> = {}): Bomber {
  return {
    id: 'bomber-1',
    position: { x: 1, y: 1 },
    direction: 'down',
    speed: BOMBER_STATS.speed,
    hp: BOMBER_STATS.hp,
    alive: true,
    range: BOMBER_STATS.range,
    canPlaceBomb: BOMBER_STATS.canPlaceBomb,
    isImmuneToOwnExplosion: BOMBER_STATS.isImmuneToOwnExplosion,
    mode: 'hunting',
    ...overrides,
  }
}

/** Toutes les dépendances sont des espions : par défaut, aucun joueur, rien de bloquant. */
function makeDeps(overrides: Partial<BomberDeps> = {}): BomberDeps {
  return {
    findNearestPlayer: vi.fn(() => null),
    isInBlastRange: vi.fn(() => false),
    canPlaceBombNow: vi.fn(() => true),
    placeBomb: vi.fn(),
    isNearOwnBombs: vi.fn(() => false),
    avoidOwnBombs: vi.fn(),
    moveTowards: vi.fn(),
    patrol: vi.fn(),
    ...overrides,
  }
}

const STATE = {} // GameState est encore `unknown` : un objet vide suffit
const DT = 1 / 60

describe('updateBomber', () => {
  it('ne fait rien quand il est mort', () => {
    const bomber = makeBomber({ alive: false })
    const deps = makeDeps()

    updateBomber(bomber, STATE, DT, deps)

    expect(deps.findNearestPlayer).not.toHaveBeenCalled()
    expect(deps.patrol).not.toHaveBeenCalled()
  })

  it('patrouille quand il ne reste aucun joueur', () => {
    const bomber = makeBomber()
    const deps = makeDeps({ findNearestPlayer: vi.fn(() => null) })

    updateBomber(bomber, STATE, DT, deps)

    expect(deps.patrol).toHaveBeenCalledOnce()
    expect(deps.placeBomb).not.toHaveBeenCalled()
  })

  it('avance vers le joueur tant qu il est hors de portée de sa bombe', () => {
    const bomber = makeBomber()
    const target = { id: 'p1', position: { x: 8, y: 1 } }
    const deps = makeDeps({
      findNearestPlayer: vi.fn(() => target),
      isInBlastRange: vi.fn(() => false),
    })

    updateBomber(bomber, STATE, DT, deps)

    expect(deps.moveTowards).toHaveBeenCalledWith(bomber, STATE, target.position, DT)
    expect(deps.placeBomb).not.toHaveBeenCalled()
    expect(bomber.mode).toBe('hunting')
  })

  it('pose une bombe et se replie quand le joueur est dans le rayon', () => {
    const bomber = makeBomber()
    const target = { id: 'p1', position: { x: 3, y: 1 } }
    const deps = makeDeps({
      findNearestPlayer: vi.fn(() => target),
      isInBlastRange: vi.fn(() => true),
      canPlaceBombNow: vi.fn(() => true),
    })

    updateBomber(bomber, STATE, DT, deps)

    expect(deps.placeBomb).toHaveBeenCalledWith(STATE, bomber.id, bomber.position, bomber.range)
    expect(bomber.mode).toBe('retreating')
    expect(deps.avoidOwnBombs).toHaveBeenCalledOnce()
  })

  it('ne pose pas deux bombes si la limite est atteinte', () => {
    const bomber = makeBomber()
    const deps = makeDeps({
      findNearestPlayer: vi.fn(() => ({ id: 'p1', position: { x: 3, y: 1 } })),
      isInBlastRange: vi.fn(() => true),
      canPlaceBombNow: vi.fn(() => false),
    })

    updateBomber(bomber, STATE, DT, deps)

    expect(deps.placeBomb).not.toHaveBeenCalled()
    expect(deps.moveTowards).toHaveBeenCalledOnce()
    expect(bomber.mode).toBe('hunting')
  })

  it('reste en repli tant qu il est près de ses bombes, puis repart en chasse', () => {
    const bomber = makeBomber({ mode: 'retreating' })
    const deps = makeDeps({ isNearOwnBombs: vi.fn(() => true) })

    updateBomber(bomber, STATE, DT, deps)
    expect(deps.avoidOwnBombs).toHaveBeenCalledOnce()
    expect(bomber.mode).toBe('retreating')

    const safeDeps = makeDeps({ isNearOwnBombs: vi.fn(() => false) })
    updateBomber(bomber, STATE, DT, safeDeps)
    expect(bomber.mode).toBe('hunting')
    expect(safeDeps.avoidOwnBombs).not.toHaveBeenCalled()
  })
})

describe('isHurtByExplosion', () => {
  it('est immunisé contre ses propres explosions', () => {
    expect(isHurtByExplosion(makeBomber(), 'bomber-1')).toBe(false)
  })

  it('prend les dégâts des explosions des autres', () => {
    expect(isHurtByExplosion(makeBomber(), 'player-1')).toBe(true)
  })
})
