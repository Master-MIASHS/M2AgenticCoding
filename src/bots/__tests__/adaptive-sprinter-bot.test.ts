/**
 * Tests du Sprinter adaptatif — équipe Bots/IA
 *
 * Ce que ces tests figurent :
 *  - P1 — Alignement actif : en patrouille, au lieu d'errer, il file
 *         sur la rangée/colonne du joueur (l'axe le plus proche,
 *         égalité → rangée) via le nouveau dep `moveTowards` ; la
 *         base elle ne fait que patrouiller ;
 *  - P2 — Feinte : pendant les 10 premières secondes, la charge
 *         exige 3 ticks consécutifs d'alignement + ligne de vue —
 *         un alignement interrompu remet le compteur à zéro ; après
 *         la phase, retour à la charge immédiate (comportement de
 *         base) ;
 *  - P3 — Mur mémorisé : un choc mémorise la direction du mur —
 *         pas de re-charge dans ce sens tant que la case est
 *         bloquée, re-charge réautorisée dès que le bloc est
 *         détruit ; le reste de la charge est identique à la base
 *         (les blocs destructibles sont détruits) ;
 *  - garde-fous : mort / pas de joueur = comportement de base.
 *
 * Convention dt : DT = 1000 — le pilote transmet la durée du tick
 * en ms (src/bots/deps.ts), donc un tick de 1 s et 10 ticks = 10 s
 * (la phase de feinte).
 */

import { describe, expect, it, vi } from 'vitest'

import { SPRINTER_STATS, updateSprinter } from '../strategies/sprinterBot'
import type { Sprinter } from '../strategies/sprinterBot'
import {
  createAdaptiveSprinterBrain,
  updateAdaptiveSprinter,
} from '../strategies/AdaptiveSprinterBot'
import type {
  AdaptiveSprinter,
  AdaptiveSprinterDeps,
} from '../strategies/AdaptiveSprinterBot'

/** Un tick dure 1 s : la phase de feinte (10 s) dure 10 ticks. */
const DT = 1000

function sprinterAdaptatif(
  x: number,
  y: number,
  mode: AdaptiveSprinter['mode'] = 'patrol',
  direction: AdaptiveSprinter['direction'] = 'right',
): AdaptiveSprinter {
  return {
    id: 's1',
    position: { x, y },
    direction,
    speed: SPRINTER_STATS.speed,
    hp: SPRINTER_STATS.hp,
    alive: true,
    canDestroyBlocks: SPRINTER_STATS.canDestroyBlocks,
    mode,
    variant: 'adaptative',
    brain: createAdaptiveSprinterBrain(),
  }
}

function sprinterDeBase(x: number, y: number, mode: Sprinter['mode'] = 'patrol'): Sprinter {
  return {
    id: 's1',
    position: { x, y },
    direction: 'right',
    speed: SPRINTER_STATS.speed,
    hp: SPRINTER_STATS.hp,
    alive: true,
    canDestroyBlocks: SPRINTER_STATS.canDestroyBlocks,
    mode,
  }
}

/** Déplacement d'une case selon la direction — `nextCell` directionnel (P3). */
const DEPLACEMENTS: Record<Sprinter['direction'], { dx: number; dy: number }> = {
  up: { dx: 0, dy: -1 },
  right: { dx: 1, dy: 0 },
  down: { dx: 0, dy: 1 },
  left: { dx: -1, dy: 0 },
}

function pasDans(from: { x: number; y: number }, dir: Sprinter['direction']): { x: number; y: number } {
  return { x: from.x + DEPLACEMENTS[dir].dx, y: from.y + DEPLACEMENTS[dir].dy }
}

/**
 * Dépendances neutres : joueur aligné et visible à (7,1), route
 * dégagée. `nextCell` tient compte de la direction (P3) ; le reste
 * reprend les dépendances factices de sprinterBot.test.ts.
 */
function fakeDeps(overrides: Partial<AdaptiveSprinterDeps> = {}): AdaptiveSprinterDeps {
  return {
    findNearestPlayer: vi.fn(() => ({ id: 'p1', position: { x: 7, y: 1 }, alive: true })),
    isAligned: vi.fn(() => true),
    hasLineOfSight: vi.fn(() => true),
    directionTowards: vi.fn(() => 'right' as const),
    nextCell: vi.fn(pasDans),
    isDestructibleBlock: vi.fn(() => false),
    destroyBlock: vi.fn(),
    isBlocked: vi.fn(() => false),
    chargeStraightLine: vi.fn(),
    stopOnWallCollision: vi.fn(),
    updateStun: vi.fn(() => false),
    patrol: vi.fn(),
    moveTowards: vi.fn(),
    ...overrides,
  }
}

const state = {} as never

describe('updateAdaptiveSprinter — garde-fous', () => {
  it('ne fait rien si le Sprinter est mort', () => {
    const sprinter = { ...sprinterAdaptatif(1, 1), alive: false }
    const deps = fakeDeps()

    updateAdaptiveSprinter(sprinter, state, DT, deps)

    expect(deps.findNearestPlayer).not.toHaveBeenCalled()
    expect(deps.patrol).not.toHaveBeenCalled()
    // L'horloge de la feinte (P2) ne tourne pas pour un mort.
    expect(sprinter.brain.time).toBe(0)
  })

  it('patrouille quand aucun joueur n’est vivant, et remet le compteur de feinte', () => {
    const sprinter = sprinterAdaptatif(1, 1)
    sprinter.brain.alignedTicks = 3
    const deps = fakeDeps({ findNearestPlayer: vi.fn(() => null) })

    updateAdaptiveSprinter(sprinter, state, DT, deps)

    expect(deps.patrol).toHaveBeenCalledOnce()
    expect(deps.moveTowards).not.toHaveBeenCalled()
    expect(sprinter.mode).toBe('patrol')
    expect(sprinter.brain.alignedTicks).toBe(0)
  })
})

describe('P1 — alignement actif : file sur la rangée/colonne du joueur', () => {
  /** Joueur donné, NON aligné : seule la visée P1 peut intervenir. */
  function depsVers(joueur: { x: number; y: number }): AdaptiveSprinterDeps {
    return fakeDeps({
      findNearestPlayer: vi.fn(() => ({ id: 'p1', position: joueur, alive: true })),
      isAligned: vi.fn(() => false),
    })
  }

  it('file sur la rangée du joueur quand elle est la plus proche', () => {
    const sprinter = sprinterAdaptatif(1, 1)
    const deps = depsVers({ x: 5, y: 3 }) // rangée : |3-1| = 2 ≤ colonne : |5-1| = 4

    updateAdaptiveSprinter(sprinter, state, DT, deps)

    expect(deps.moveTowards).toHaveBeenCalledWith(sprinter, state, { x: 1, y: 3 }, DT)
    expect(deps.chargeStraightLine).not.toHaveBeenCalled()
    expect(sprinter.mode).toBe('patrol')
    expect(sprinter.brain.alignedTicks).toBe(0)
  })

  it('file sur la colonne du joueur quand elle est la plus proche', () => {
    const sprinter = sprinterAdaptatif(1, 1)
    const deps = depsVers({ x: 3, y: 7 }) // colonne : |3-1| = 2 < rangée : |7-1| = 6

    updateAdaptiveSprinter(sprinter, state, DT, deps)

    expect(deps.moveTowards).toHaveBeenCalledWith(sprinter, state, { x: 3, y: 1 }, DT)
  })

  it('à égalité, c’est la rangée qui l’emporte', () => {
    const sprinter = sprinterAdaptatif(1, 1)
    const deps = depsVers({ x: 4, y: 4 }) // rangée 3 = colonne 3

    updateAdaptiveSprinter(sprinter, state, DT, deps)

    expect(deps.moveTowards).toHaveBeenCalledWith(sprinter, state, { x: 1, y: 4 }, DT)
  })

  it('la base ne vise rien : elle patrouille', () => {
    const sprinter = sprinterDeBase(1, 1)
    const deps = depsVers({ x: 5, y: 3 })

    updateSprinter(sprinter, state, DT, deps)

    expect(deps.patrol).toHaveBeenCalledOnce()
    expect(sprinter.mode).toBe('patrol')
  })
})

describe('P2 — feinte : alignement soutenu requis pendant les 10 premières secondes', () => {
  it('ne charge pas au premier alignement (début de partie)', () => {
    const sprinter = sprinterAdaptatif(1, 1)
    const deps = fakeDeps() // aligné et visible

    updateAdaptiveSprinter(sprinter, state, DT, deps)

    // Pendant la feinte, l'alignement d'un tick ne suffit pas : le
    // Sprinter patrouille normalement — rien ne le trahit.
    expect(sprinter.mode).toBe('patrol')
    expect(deps.patrol).toHaveBeenCalledOnce()
    expect(deps.chargeStraightLine).not.toHaveBeenCalled()
    expect(sprinter.brain.alignedTicks).toBe(1)
  })

  it('charge après 3 ticks consécutifs d’alignement', () => {
    const sprinter = sprinterAdaptatif(1, 1)
    const deps = fakeDeps()
    const modes: AdaptiveSprinter['mode'][] = []

    for (let t = 0; t < 3; t += 1) {
      updateAdaptiveSprinter(sprinter, state, DT, deps)
      modes.push(sprinter.mode)
    }

    expect(modes).toEqual(['patrol', 'patrol', 'charging'])
    expect(deps.patrol).toHaveBeenCalledTimes(2)
    expect(deps.chargeStraightLine).toHaveBeenCalledOnce()
    // La direction est verrouillée vers la cible au moment du départ.
    expect(sprinter.direction).toBe('right')
  })

  it('un alignement interrompu remet le compteur à zéro', () => {
    const sprinter = sprinterAdaptatif(1, 1)
    let aligne = true
    const deps = fakeDeps({ isAligned: vi.fn(() => aligne) })
    const modes: AdaptiveSprinter['mode'][] = []

    for (const etat of [true, false, true, true, true]) {
      aligne = etat
      updateAdaptiveSprinter(sprinter, state, DT, deps)
      modes.push(sprinter.mode)
    }

    // Le tick non aligné casse la série : on repart de zéro, la charge
    // n'arrive qu'au 5ᵉ tick (3 alignements consécutifs après la coupure).
    expect(modes).toEqual(['patrol', 'patrol', 'patrol', 'patrol', 'charging'])
    expect(deps.moveTowards).toHaveBeenCalledTimes(1)
    expect(deps.chargeStraightLine).toHaveBeenCalledOnce()
  })

  it('après 10 s, retour à la charge immédiate', () => {
    const sprinter = sprinterAdaptatif(1, 1)
    sprinter.brain.time = 10 * DT // la phase de feinte est terminée
    const deps = fakeDeps()

    updateAdaptiveSprinter(sprinter, state, DT, deps)

    expect(sprinter.mode).toBe('charging')
    expect(deps.chargeStraightLine).toHaveBeenCalledOnce()
    expect(deps.patrol).not.toHaveBeenCalled()
  })
})

describe('P3 — mur mémorisé : pas de re-charge tant que le mur est là', () => {
  it('mémorise la direction du choc et attend que le bloc soit détruit', () => {
    const sprinter = sprinterAdaptatif(1, 1)
    sprinter.brain.time = 60 * DT // feinte terminée : charge immédiate
    let mure = true
    let recuperable = false
    const deps = fakeDeps({
      isBlocked: vi.fn((_s, caseCell) => mure && caseCell.x === 2 && caseCell.y === 1),
      updateStun: vi.fn(() => recuperable),
    })

    // 1er tick : charge à droite, choc contre le mur en (2,1).
    updateAdaptiveSprinter(sprinter, state, DT, deps)
    expect(sprinter.mode).toBe('stunned')
    expect(sprinter.brain.lastWallDir).toBe('right')
    expect(deps.stopOnWallCollision).toHaveBeenCalledOnce()
    expect(deps.chargeStraightLine).not.toHaveBeenCalled()

    // 2ᵉ tick : toujours sonné (la récupération n'est pas finie).
    updateAdaptiveSprinter(sprinter, state, DT, deps)
    expect(sprinter.mode).toBe('stunned')

    // Récupération : retour en patrouille, compteur de feinte remis à zéro.
    recuperable = true
    updateAdaptiveSprinter(sprinter, state, DT, deps)
    expect(sprinter.mode).toBe('patrol')
    expect(sprinter.brain.alignedTicks).toBe(0)

    // Aligné, mais le mur est encore là : pas de re-charge à droite —
    // il file sur la case d'alignement (ici, la sienne).
    updateAdaptiveSprinter(sprinter, state, DT, deps)
    expect(sprinter.mode).toBe('patrol')
    expect(deps.chargeStraightLine).not.toHaveBeenCalled()
    expect(deps.moveTowards).toHaveBeenCalledWith(sprinter, state, { x: 1, y: 1 }, DT)

    // Le bloc est détruit (par une autre source) : la re-charge est
    // réautorisée.
    mure = false
    updateAdaptiveSprinter(sprinter, state, DT, deps)
    expect(sprinter.mode).toBe('charging')
    expect(deps.chargeStraightLine).toHaveBeenCalledOnce()
  })

  it('la direction mémorisée est celle du choc, pas une autre', () => {
    const sprinter = sprinterAdaptatif(1, 1)
    sprinter.brain.time = 60 * DT
    sprinter.brain.lastWallDir = 'right' // un choc à droite, le mur est toujours là
    const deps = fakeDeps({
      findNearestPlayer: vi.fn(() => ({ id: 'p1', position: { x: 1, y: 7 }, alive: true })),
      directionTowards: vi.fn(() => 'down' as const),
      isBlocked: vi.fn((_s, caseCell) => caseCell.x === 2 && caseCell.y === 1),
    })

    updateAdaptiveSprinter(sprinter, state, DT, deps)

    // Le joueur est en bas : charger vers le bas n'est pas bloqué par
    // le mur de droite.
    expect(sprinter.mode).toBe('charging')
    expect(sprinter.direction).toBe('down')
    expect(deps.chargeStraightLine).toHaveBeenCalledOnce()
  })

  it('la charge reste identique à la base : le bloc destructible est détruit', () => {
    const sprinter = sprinterAdaptatif(1, 1, 'charging', 'down')
    const deps = fakeDeps({ isDestructibleBlock: vi.fn(() => true) })

    updateAdaptiveSprinter(sprinter, state, DT, deps)

    expect(deps.destroyBlock).toHaveBeenCalledWith(state, { x: 1, y: 2 })
    expect(deps.chargeStraightLine).toHaveBeenCalledOnce()
  })
})
