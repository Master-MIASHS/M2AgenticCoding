/**
 * Tests du Bomber — équipe Bots/IA
 *
 * `bomberBot.ts` ne contient que l'ORCHESTRATION : tout son
 * comportement concret arrive par `BomberDeps`, qu'aucun module
 * n'implémente encore. On teste donc la machine à états
 * ('hunting' ↔ 'retreating') avec des dépendances factices qui
 * enregistrent les appels — ce qui est précisément ce qu'il y a à
 * vérifier ici : l'enchaînement des décisions, pas le déplacement.
 */

import { describe, expect, it, vi } from 'vitest'

import { BOMBER_STATS, isHurtByExplosion, updateBomber } from '../strategies/bomberBot'
import type { Bomber, BomberDeps } from '../strategies/bomberBot'

function bomberAt(x: number, y: number, mode: Bomber['mode'] = 'hunting'): Bomber {
  return {
    id: 'b1',
    position: { x, y },
    direction: 'right',
    speed: BOMBER_STATS.speed,
    hp: BOMBER_STATS.hp,
    alive: true,
    range: BOMBER_STATS.range,
    canPlaceBomb: BOMBER_STATS.canPlaceBomb,
    isImmuneToOwnExplosion: BOMBER_STATS.isImmuneToOwnExplosion,
    mode,
  }
}

/** Dépendances neutres : rien ne bloque, rien ne se passe. Surchargeables. */
function fakeDeps(overrides: Partial<BomberDeps> = {}): BomberDeps {
  return {
    findNearestPlayer: vi.fn(() => ({ id: 'p1', position: { x: 5, y: 1 }, alive: true })),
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

const state = {} as never

describe('updateBomber — garde-fous', () => {
  it('ne fait rien si le Bomber est mort', () => {
    const bomber = { ...bomberAt(1, 1), alive: false }
    const deps = fakeDeps()

    updateBomber(bomber, state, 16, deps)

    expect(deps.findNearestPlayer).not.toHaveBeenCalled()
    expect(deps.patrol).not.toHaveBeenCalled()
  })
})

describe('updateBomber — mode hunting', () => {
  it('patrouille quand aucun joueur n’est vivant', () => {
    const bomber = bomberAt(1, 1)
    const deps = fakeDeps({ findNearestPlayer: vi.fn(() => null) })

    updateBomber(bomber, state, 16, deps)

    expect(deps.patrol).toHaveBeenCalledOnce()
    expect(deps.moveTowards).not.toHaveBeenCalled()
    expect(bomber.mode).toBe('hunting')
  })

  it('avance vers le joueur quand il n’est pas dans le souffle', () => {
    const bomber = bomberAt(1, 1)
    const deps = fakeDeps({ isInBlastRange: vi.fn(() => false) })

    updateBomber(bomber, state, 16, deps)

    expect(deps.moveTowards).toHaveBeenCalledOnce()
    expect(deps.placeBomb).not.toHaveBeenCalled()
    expect(bomber.mode).toBe('hunting')
  })

  it('pose une bombe et bascule en retraite quand le joueur est dans le souffle', () => {
    const bomber = bomberAt(1, 1)
    const deps = fakeDeps({ isInBlastRange: vi.fn(() => true) })

    updateBomber(bomber, state, 16, deps)

    expect(deps.placeBomb).toHaveBeenCalledOnce()
    expect(bomber.mode).toBe('retreating')
    // Il s'écarte dans le même tick : il ne reste pas sur sa bombe.
    expect(deps.avoidOwnBombs).toHaveBeenCalledOnce()
  })

  it('pose la bombe à sa position et avec sa portée, pour son compte', () => {
    const bomber = bomberAt(4, 2)
    const deps = fakeDeps({ isInBlastRange: vi.fn(() => true) })

    updateBomber(bomber, state, 16, deps)

    expect(deps.placeBomb).toHaveBeenCalledWith(state, 'b1', { x: 4, y: 2 }, BOMBER_STATS.range)
  })

  it('ne pose pas si la limite de bombes est atteinte, et continue d’avancer', () => {
    const bomber = bomberAt(1, 1)
    const deps = fakeDeps({
      isInBlastRange: vi.fn(() => true),
      canPlaceBombNow: vi.fn(() => false),
    })

    updateBomber(bomber, state, 16, deps)

    expect(deps.placeBomb).not.toHaveBeenCalled()
    expect(deps.moveTowards).toHaveBeenCalledOnce()
    expect(bomber.mode).toBe('hunting')
  })

  it('ne pose pas s’il n’a pas la capacité', () => {
    const bomber = { ...bomberAt(1, 1), canPlaceBomb: false }
    const deps = fakeDeps({ isInBlastRange: vi.fn(() => true) })

    updateBomber(bomber, state, 16, deps)

    expect(deps.placeBomb).not.toHaveBeenCalled()
    expect(deps.moveTowards).toHaveBeenCalledOnce()
  })
})

describe('updateBomber — mode retreating', () => {
  it('continue de fuir tant qu’il est près de ses bombes', () => {
    const bomber = bomberAt(1, 1, 'retreating')
    const deps = fakeDeps({ isNearOwnBombs: vi.fn(() => true) })

    updateBomber(bomber, state, 16, deps)

    expect(deps.avoidOwnBombs).toHaveBeenCalledOnce()
    expect(bomber.mode).toBe('retreating')
    // Il ne reprend pas la chasse dans le même tick.
    expect(deps.findNearestPlayer).not.toHaveBeenCalled()
  })

  it('reprend la chasse dès qu’il est hors de portée de ses bombes', () => {
    const bomber = bomberAt(1, 1, 'retreating')
    const deps = fakeDeps({ isNearOwnBombs: vi.fn(() => false) })

    updateBomber(bomber, state, 16, deps)

    expect(bomber.mode).toBe('hunting')
    expect(deps.avoidOwnBombs).not.toHaveBeenCalled()
  })
})

describe('isHurtByExplosion', () => {
  it('épargne le Bomber de sa propre explosion', () => {
    const bomber = bomberAt(1, 1)
    expect(isHurtByExplosion(bomber, 'b1')).toBe(false)
  })

  it('le blesse quand l’explosion vient d’un autre', () => {
    const bomber = bomberAt(1, 1)
    expect(isHurtByExplosion(bomber, 'autre')).toBe(true)
  })

  it('le blesse même par sa propre bombe s’il perd l’immunité', () => {
    const bomber = { ...bomberAt(1, 1), isImmuneToOwnExplosion: false }
    expect(isHurtByExplosion(bomber, 'b1')).toBe(true)
  })
})

describe('fiche du Bomber', () => {
  it('correspond à la table de design', () => {
    expect(BOMBER_STATS).toMatchObject({
      speed: 1.0,
      hp: 1,
      damage: 1,
      range: 2,
      canPlaceBomb: true,
      isImmuneToOwnExplosion: true,
    })
  })
})
