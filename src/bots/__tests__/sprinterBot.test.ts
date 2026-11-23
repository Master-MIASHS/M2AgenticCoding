/**
 * Tests du Sprinter — équipe Bots/IA
 *
 * Comme le Bomber, `sprinterBot.ts` est une pure orchestration dont
 * tout le comportement passe par `SprinterDeps`. On vérifie donc la
 * machine à états 'patrol' → 'charging' → 'stunned' avec des
 * dépendances factices, et notamment le point qui fait l'identité du
 * Sprinter : une fois lancé, sa direction est VERROUILLÉE — il ne
 * suit plus le joueur.
 */

import { describe, expect, it, vi } from 'vitest'

import { SPRINTER_STATS, updateSprinter } from '../strategies/sprinterBot'
import type { Sprinter, SprinterDeps } from '../strategies/sprinterBot'

function sprinterAt(
  x: number,
  y: number,
  mode: Sprinter['mode'] = 'patrol',
  direction: Sprinter['direction'] = 'right',
): Sprinter {
  return {
    id: 's1',
    position: { x, y },
    direction,
    speed: SPRINTER_STATS.speed,
    hp: SPRINTER_STATS.hp,
    alive: true,
    canDestroyBlocks: SPRINTER_STATS.canDestroyBlocks,
    mode,
  }
}

/** Dépendances neutres : joueur aligné et visible, route dégagée. */
function fakeDeps(overrides: Partial<SprinterDeps> = {}): SprinterDeps {
  return {
    findNearestPlayer: vi.fn(() => ({ id: 'p1', position: { x: 7, y: 1 }, alive: true })),
    isAligned: vi.fn(() => true),
    hasLineOfSight: vi.fn(() => true),
    directionTowards: vi.fn(() => 'right' as const),
    nextCell: vi.fn((from: { x: number; y: number }) => ({ x: from.x + 1, y: from.y })),
    isDestructibleBlock: vi.fn(() => false),
    destroyBlock: vi.fn(),
    isBlocked: vi.fn(() => false),
    chargeStraightLine: vi.fn(),
    stopOnWallCollision: vi.fn(),
    updateStun: vi.fn(() => false),
    patrol: vi.fn(),
    ...overrides,
  }
}

const state = {} as never

describe('updateSprinter — garde-fous', () => {
  it('ne fait rien si le Sprinter est mort', () => {
    const sprinter = { ...sprinterAt(1, 1), alive: false }
    const deps = fakeDeps()

    updateSprinter(sprinter, state, 16, deps)

    expect(deps.findNearestPlayer).not.toHaveBeenCalled()
    expect(deps.patrol).not.toHaveBeenCalled()
  })
})

describe('updateSprinter — mode patrol', () => {
  it('patrouille quand aucun joueur n’est vivant', () => {
    const sprinter = sprinterAt(1, 1)
    const deps = fakeDeps({ findNearestPlayer: vi.fn(() => null) })

    updateSprinter(sprinter, state, 16, deps)

    expect(deps.patrol).toHaveBeenCalledOnce()
    expect(sprinter.mode).toBe('patrol')
  })

  it('patrouille quand le joueur n’est pas aligné', () => {
    const sprinter = sprinterAt(1, 1)
    const deps = fakeDeps({ isAligned: vi.fn(() => false) })

    updateSprinter(sprinter, state, 16, deps)

    expect(deps.patrol).toHaveBeenCalledOnce()
    expect(sprinter.mode).toBe('patrol')
  })

  it('patrouille quand la ligne de vue est coupée', () => {
    const sprinter = sprinterAt(1, 1)
    const deps = fakeDeps({ hasLineOfSight: vi.fn(() => false) })

    updateSprinter(sprinter, state, 16, deps)

    expect(deps.patrol).toHaveBeenCalledOnce()
    expect(sprinter.mode).toBe('patrol')
  })

  it('déclenche la charge sur un joueur aligné et visible', () => {
    const sprinter = sprinterAt(1, 1, 'patrol', 'up')
    const deps = fakeDeps()

    updateSprinter(sprinter, state, 16, deps)

    expect(sprinter.mode).toBe('charging')
    // La direction est verrouillée vers la cible au moment du départ.
    expect(sprinter.direction).toBe('right')
    expect(deps.chargeStraightLine).toHaveBeenCalledOnce()
    expect(deps.patrol).not.toHaveBeenCalled()
  })

  it('consulte la ligne de vue en tenant compte de can_destroy_blocks', () => {
    const sprinter = sprinterAt(1, 1)
    const deps = fakeDeps()

    updateSprinter(sprinter, state, 16, deps)

    expect(deps.hasLineOfSight).toHaveBeenCalledWith(
      state,
      { x: 1, y: 1 },
      { x: 7, y: 1 },
      true,
    )
  })
})

describe('updateSprinter — mode charging', () => {
  it('garde son cap et ne reconsulte pas le joueur', () => {
    const sprinter = sprinterAt(1, 1, 'charging', 'down')
    const deps = fakeDeps()

    updateSprinter(sprinter, state, 16, deps)

    expect(sprinter.direction).toBe('down')
    expect(deps.findNearestPlayer).not.toHaveBeenCalled()
    expect(deps.chargeStraightLine).toHaveBeenCalledOnce()
  })

  it('détruit un bloc destructible sur sa route', () => {
    const sprinter = sprinterAt(1, 1, 'charging')
    const deps = fakeDeps({ isDestructibleBlock: vi.fn(() => true) })

    updateSprinter(sprinter, state, 16, deps)

    expect(deps.destroyBlock).toHaveBeenCalledWith(state, { x: 2, y: 1 })
  })

  it('ne détruit rien s’il n’a pas la capacité', () => {
    const sprinter = { ...sprinterAt(1, 1, 'charging'), canDestroyBlocks: false }
    const deps = fakeDeps({ isDestructibleBlock: vi.fn(() => true) })

    updateSprinter(sprinter, state, 16, deps)

    expect(deps.destroyBlock).not.toHaveBeenCalled()
  })

  it('s’arrête et devient sonné contre un obstacle infranchissable', () => {
    const sprinter = sprinterAt(1, 1, 'charging')
    const deps = fakeDeps({ isBlocked: vi.fn(() => true) })

    updateSprinter(sprinter, state, 16, deps)

    expect(deps.stopOnWallCollision).toHaveBeenCalledOnce()
    expect(sprinter.mode).toBe('stunned')
    expect(deps.chargeStraightLine).not.toHaveBeenCalled()
  })
})

describe('updateSprinter — mode stunned', () => {
  it('reste sonné tant que la récupération n’est pas finie', () => {
    const sprinter = sprinterAt(1, 1, 'stunned')
    const deps = fakeDeps({ updateStun: vi.fn(() => false) })

    updateSprinter(sprinter, state, 16, deps)

    expect(sprinter.mode).toBe('stunned')
    expect(deps.chargeStraightLine).not.toHaveBeenCalled()
    expect(deps.patrol).not.toHaveBeenCalled()
  })

  it('repart en patrouille une fois récupéré', () => {
    const sprinter = sprinterAt(1, 1, 'stunned')
    const deps = fakeDeps({ updateStun: vi.fn(() => true) })

    updateSprinter(sprinter, state, 16, deps)

    expect(sprinter.mode).toBe('patrol')
    // La patrouille elle-même reprend au tick suivant, pas dans celui-ci.
    expect(deps.patrol).not.toHaveBeenCalled()
  })
})

describe('fiche du Sprinter', () => {
  it('correspond à la table de design', () => {
    expect(SPRINTER_STATS).toMatchObject({
      speed: 2.0,
      hp: 1,
      damage: 1,
      range: 0,
      canDestroyBlocks: true,
    })
  })
})
