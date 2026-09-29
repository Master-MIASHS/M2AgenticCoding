// Tests du Sprinter / Fonceur.
// Le bot n'implémente rien : on lui injecte de fausses dépendances (vi.fn())
// et on vérifie quelles fonctions il appelle et dans quel état il se met.

import { describe, expect, it, vi } from 'vitest'
import { SPRINTER_STATS, updateSprinter } from '../strategies/sprinterBot'
import type { Sprinter, SprinterDeps } from '../strategies/sprinterBot'

function makeSprinter(overrides: Partial<Sprinter> = {}): Sprinter {
  return {
    id: 'sprinter-1',
    position: { x: 1, y: 1 },
    direction: 'right',
    speed: SPRINTER_STATS.speed,
    hp: SPRINTER_STATS.hp,
    alive: true,
    canDestroyBlocks: SPRINTER_STATS.canDestroyBlocks,
    mode: 'patrol',
    ...overrides,
  }
}

/** Par défaut : aucun joueur, rien de bloquant, aucun bloc destructible. */
function makeDeps(overrides: Partial<SprinterDeps> = {}): SprinterDeps {
  return {
    findNearestPlayer: vi.fn(() => null),
    isAligned: vi.fn(() => false),
    hasLineOfSight: vi.fn(() => false),
    directionTowards: vi.fn(() => 'right' as const),
    nextCell: vi.fn((from) => ({ x: from.x + 1, y: from.y })),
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

/** Un joueur aligné, visible, sur la droite. */
function huntingDeps(overrides: Partial<SprinterDeps> = {}): SprinterDeps {
  return makeDeps({
    findNearestPlayer: vi.fn(() => ({ id: 'p1', position: { x: 5, y: 1 } })),
    isAligned: vi.fn(() => true),
    hasLineOfSight: vi.fn(() => true),
    ...overrides,
  })
}

const STATE = {} // GameState est encore `unknown` : un objet vide suffit
const DT = 1 / 60

describe('updateSprinter — patrouille', () => {
  it('ne fait rien quand il est mort', () => {
    const deps = makeDeps()

    updateSprinter(makeSprinter({ alive: false }), STATE, DT, deps)

    expect(deps.findNearestPlayer).not.toHaveBeenCalled()
    expect(deps.patrol).not.toHaveBeenCalled()
  })

  it('patrouille quand aucun joueur ne reste', () => {
    const sprinter = makeSprinter()
    const deps = makeDeps({ findNearestPlayer: vi.fn(() => null) })

    updateSprinter(sprinter, STATE, DT, deps)

    expect(deps.patrol).toHaveBeenCalledOnce()
    expect(sprinter.mode).toBe('patrol')
  })

  it('patrouille quand le joueur n est pas aligné', () => {
    const sprinter = makeSprinter()
    const deps = makeDeps({
      findNearestPlayer: vi.fn(() => ({ id: 'p1', position: { x: 4, y: 7 } })),
      isAligned: vi.fn(() => false),
    })

    updateSprinter(sprinter, STATE, DT, deps)

    expect(deps.patrol).toHaveBeenCalledOnce()
    expect(deps.chargeStraightLine).not.toHaveBeenCalled()
    expect(sprinter.mode).toBe('patrol')
  })

  it('patrouille quand le joueur est aligné mais caché derrière un mur', () => {
    const sprinter = makeSprinter()
    const deps = makeDeps({
      findNearestPlayer: vi.fn(() => ({ id: 'p1', position: { x: 5, y: 1 } })),
      isAligned: vi.fn(() => true),
      hasLineOfSight: vi.fn(() => false),
    })

    updateSprinter(sprinter, STATE, DT, deps)

    expect(deps.patrol).toHaveBeenCalledOnce()
    expect(sprinter.mode).toBe('patrol')
  })
})

describe('updateSprinter — charge', () => {
  it('fonce dès que le joueur est aligné et visible', () => {
    const sprinter = makeSprinter()
    const deps = huntingDeps({ directionTowards: vi.fn(() => 'right' as const) })

    updateSprinter(sprinter, STATE, DT, deps)

    expect(sprinter.mode).toBe('charging')
    expect(sprinter.direction).toBe('right')
    expect(deps.chargeStraightLine).toHaveBeenCalledOnce()
    expect(deps.patrol).not.toHaveBeenCalled()
  })

  it('ignore les blocs destructibles pour décider de charger', () => {
    const deps = huntingDeps()

    updateSprinter(makeSprinter(), STATE, DT, deps)

    // le 4e argument est `ignoreDestructible`, vrai car il peut casser les blocs
    expect(deps.hasLineOfSight).toHaveBeenCalledWith(STATE, { x: 1, y: 1 }, { x: 5, y: 1 }, true)
  })

  it('garde sa direction pendant la charge, même si le joueur se décale', () => {
    const sprinter = makeSprinter({ mode: 'charging', direction: 'right' })
    const deps = makeDeps({
      findNearestPlayer: vi.fn(() => ({ id: 'p1', position: { x: 1, y: 9 } })),
      directionTowards: vi.fn(() => 'down' as const),
    })

    updateSprinter(sprinter, STATE, DT, deps)

    expect(sprinter.direction).toBe('right')
    expect(deps.directionTowards).not.toHaveBeenCalled()
    expect(deps.findNearestPlayer).not.toHaveBeenCalled()
  })

  it('détruit le bloc destructible sur sa route et continue', () => {
    const sprinter = makeSprinter({ mode: 'charging' })
    const deps = makeDeps({
      isDestructibleBlock: vi.fn(() => true),
      isBlocked: vi.fn(() => false), // le bloc vient d être détruit
    })

    updateSprinter(sprinter, STATE, DT, deps)

    expect(deps.destroyBlock).toHaveBeenCalledWith(STATE, { x: 2, y: 1 })
    expect(deps.chargeStraightLine).toHaveBeenCalledOnce()
    expect(sprinter.mode).toBe('charging')
  })

  it('ne détruit rien s il n a pas la capacité', () => {
    const sprinter = makeSprinter({ mode: 'charging', canDestroyBlocks: false })
    const deps = makeDeps({
      isDestructibleBlock: vi.fn(() => true),
      isBlocked: vi.fn(() => true), // le bloc reste un obstacle
    })

    updateSprinter(sprinter, STATE, DT, deps)

    expect(deps.destroyBlock).not.toHaveBeenCalled()
    expect(sprinter.mode).toBe('stunned')
  })
})

describe('updateSprinter — choc et récupération', () => {
  it('s arrête contre un mur et reste sonné', () => {
    const sprinter = makeSprinter({ mode: 'charging' })
    const deps = makeDeps({ isBlocked: vi.fn(() => true) })

    updateSprinter(sprinter, STATE, DT, deps)

    expect(deps.stopOnWallCollision).toHaveBeenCalledWith(sprinter)
    expect(deps.chargeStraightLine).not.toHaveBeenCalled()
    expect(sprinter.mode).toBe('stunned')
  })

  it('ne bouge pas tant qu il est sonné', () => {
    const sprinter = makeSprinter({ mode: 'stunned' })
    const deps = makeDeps({ updateStun: vi.fn(() => false) })

    updateSprinter(sprinter, STATE, DT, deps)

    expect(deps.updateStun).toHaveBeenCalledWith(sprinter, DT)
    expect(deps.patrol).not.toHaveBeenCalled()
    expect(deps.chargeStraightLine).not.toHaveBeenCalled()
    expect(sprinter.mode).toBe('stunned')
  })

  it('repasse en patrouille à la fin de la récupération', () => {
    const sprinter = makeSprinter({ mode: 'stunned' })
    const deps = makeDeps({ updateStun: vi.fn(() => true) })

    updateSprinter(sprinter, STATE, DT, deps)

    expect(sprinter.mode).toBe('patrol')
  })
})

describe('SPRINTER_STATS', () => {
  it('respecte la fiche du tableau des ennemis', () => {
    expect(SPRINTER_STATS).toEqual({
      speed: 2.0,
      hp: 1,
      damage: 1,
      range: 0,
      canDestroyBlocks: true,
    })
  })
})
