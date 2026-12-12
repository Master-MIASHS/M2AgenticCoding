/**
 * Tests du Bomber adaptatif — équipe Bots/IA
 *
 * Ce que ces tests figurent :
 *  - B1 — Bombe anticipée : un joueur qui fuit en ligne droite
 *         (prévisible) est visé à sa position PRÉDITE (lead ∝ vitesse
 *         mesurée, horizon 2 ticks — mèche) : le Bomber coupe la fuite,
 *         là où la base ne vise que la position actuelle et ne pose
 *         jamais ;
 *  - B2 — Joueur campé : à portée de bombe, l'adaptatif STOPPE son
 *         approche (la bombe posée travaille) ; la base harcèle en
 *         boucle ;
 *  - B3 — Rampe d'agression : pendant 60 s, l'adaptatif évite ses
 *         bombes comme la base ; ensuite il est immunisé de toute
 *         façon, il ne perd plus de temps en retraite ;
 *  - non-régression : sans observation utile, l'adaptatif décide comme
 *         le Bomber de base (`updateBomber`).
 *
 * Convention dt : DT = 1000 — le pilote transmet la durée du tick en
 * ms (src/bots/deps.ts), donc un tick de 1 s et 60 ticks = 60 s.
 */

import { describe, expect, it, vi } from 'vitest'

import { BOMBER_STATS, updateBomber } from '../strategies/bomberBot'
import type { Bomber, BomberDeps } from '../strategies/bomberBot'
import {
  createAdaptiveBomberBrain,
  updateAdaptiveBomber,
} from '../strategies/AdaptiveBomberBot'
import type { AdaptiveBomber } from '../strategies/AdaptiveBomberBot'
import type { BotGameState } from '../../../types/BotStrategy'
import type { Position } from '../../../types/Position'

/** Un tick dure 1 s : la rampe d'agression (60 s) dure 60 ticks. */
const DT = 1000

function bomberAdaptatif(
  x: number,
  y: number,
  mode: AdaptiveBomber['mode'] = 'hunting',
): AdaptiveBomber {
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
    variant: 'adaptative',
    brain: createAdaptiveBomberBrain(),
  }
}

function bomberDeBase(x: number, y: number, mode: Bomber['mode'] = 'hunting'): Bomber {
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

describe('updateAdaptiveBomber — garde-fous', () => {
  it('ne fait rien si le Bomber est mort', () => {
    const bomber = { ...bomberAdaptatif(1, 1), alive: false }
    const deps = fakeDeps()

    updateAdaptiveBomber(bomber, state, DT, deps)

    expect(deps.findNearestPlayer).not.toHaveBeenCalled()
    expect(deps.patrol).not.toHaveBeenCalled()
    // L'horloge de la rampe (B3) ne tourne pas pour un mort.
    expect(bomber.brain.time).toBe(0)
  })

  it('patrouille quand aucun joueur n’est vivant', () => {
    const bomber = bomberAdaptatif(1, 1)
    const deps = fakeDeps({ findNearestPlayer: vi.fn(() => null) })

    updateAdaptiveBomber(bomber, state, DT, deps)

    expect(deps.patrol).toHaveBeenCalledOnce()
    expect(deps.moveTowards).not.toHaveBeenCalled()
    expect(bomber.mode).toBe('hunting')
  })
})

describe('B1 — bombe anticipée : viser la position prédite du fuyard', () => {
  /**
   * Le joueur fuit à droite, 2 cases/tick : (3,1) → (5,1) → (7,1).
   * `joueur` est remplacé entre les ticks, comme le ferait le Core.
   */
  function fuite() {
    let joueur = { x: 3, y: 1 }
    // Mèches nommées : `deps` est typé BomberDeps (qui n'expose pas `.mock`),
    // on garde la référence aux mocks pour inspecter `.mock.calls`.
    // La signature complète est portée par le générique : `.mock.calls`
    // est typé en tuple, et l'implémentation n'a pas d'arg inutilisé.
    const isInBlastRange = vi.fn<
      (state: BotGameState, from: Position, target: Position, range: number) => boolean
    >((_s, _from, cible) => cible.x === 11 && cible.y === 1)
    const moveTowards = vi.fn<(bomber: Bomber, state: BotGameState, target: Position, dt: number) => void>()
    const deps = fakeDeps({
      findNearestPlayer: vi.fn(() => ({ id: 'p1', position: joueur, alive: true })),
      // Seule la case PRÉDITE (11,1) serait dans le souffle.
      isInBlastRange,
      moveTowards,
    })
    return { deps, isInBlastRange, moveTowards, avancer: () => { joueur = { x: joueur.x + 2, y: 1 } } }
  }

  it('coupe la fuite : au 3ᵉ tick la bombe vise (11,1), pas (7,1)', () => {
    const bomber = bomberAdaptatif(1, 1)
    const { deps, isInBlastRange, moveTowards, avancer } = fuite()

    updateAdaptiveBomber(bomber, state, DT, deps)
    avancer()
    updateAdaptiveBomber(bomber, state, DT, deps)
    avancer()
    updateAdaptiveBomber(bomber, state, DT, deps)

    // Ticks 1-2 : fenêtre insuffisante, pas encore « prévisible » → la
    // visée est la position actuelle. Tick 3 : ligne droite à 2 cases/
    // tick → lead = round(2 × 2) = 4 → visée (7+4, 1) = (11,1).
    expect(isInBlastRange.mock.calls.map((appel) => appel[2])).toEqual([
      { x: 3, y: 1 },
      { x: 5, y: 1 },
      { x: 11, y: 1 },
    ])
    // Avant la prédiction, il s'approchait de la position réelle.
    expect(moveTowards.mock.calls.map((appel) => appel[2])).toEqual([
      { x: 3, y: 1 },
      { x: 5, y: 1 },
    ])

    // La bombe est posée sur la case du Bomber, avec sa portée, pour
    // son compte — et il s'écarte dans le même tick.
    expect(deps.placeBomb).toHaveBeenCalledOnce()
    expect(deps.placeBomb).toHaveBeenCalledWith(state, 'b1', { x: 1, y: 1 }, BOMBER_STATS.range)
    expect(bomber.mode).toBe('retreating')
    expect(deps.avoidOwnBombs).toHaveBeenCalledOnce()
  })

  it('la base vise la position actuelle et ne coupe pas la fuite', () => {
    const bomber = bomberDeBase(1, 1)
    const { deps, isInBlastRange, avancer } = fuite()

    updateBomber(bomber, state, DT, deps)
    avancer()
    updateBomber(bomber, state, DT, deps)
    avancer()
    updateBomber(bomber, state, DT, deps)

    expect(isInBlastRange.mock.calls.map((appel) => appel[2])).toEqual([
      { x: 3, y: 1 },
      { x: 5, y: 1 },
      { x: 7, y: 1 },
    ])
    expect(deps.placeBomb).not.toHaveBeenCalled()
    expect(bomber.mode).toBe('hunting')
    // Trois approches successives, sans jamais couper la trajectoire.
    expect(deps.moveTowards).toHaveBeenCalledTimes(3)
  })
})

describe('B2 — joueur campé : stopper l’approche au lieu de harceler', () => {
  // Joueur immobile (5,1) à portée de bombe, mais le Bomber ne peut pas
  // poser (limite atteinte) : la seule différence entre les deux
  // versions est l'approche.
  function depsJoueurCampes(): BomberDeps {
    return fakeDeps({
      isInBlastRange: vi.fn(() => true),
      canPlaceBombNow: vi.fn(() => false),
    })
  }

  it('l’adaptatif stoppe sa 4ᵉ approche (camp reconnu à la 4ᵉ observation)', () => {
    const bomber = bomberAdaptatif(1, 1)
    const deps = depsJoueurCampes()

    for (let t = 0; t < 4; t += 1) updateAdaptiveBomber(bomber, state, DT, deps)

    // À la 4ᵉ observation, le joueur est campé (4 positions, aucun
    // déplacement) et à portée → l'approche s'arrête, la bombe posée
    // travaille.
    expect(deps.moveTowards).toHaveBeenCalledTimes(3)
    expect(deps.placeBomb).not.toHaveBeenCalled()
    expect(bomber.mode).toBe('hunting')
  })

  it('la base harcèle : 4 approches sur 4 ticks', () => {
    const bomber = bomberDeBase(1, 1)
    const deps = depsJoueurCampes()

    for (let t = 0; t < 4; t += 1) updateBomber(bomber, state, DT, deps)

    expect(deps.moveTowards).toHaveBeenCalledTimes(4)
    expect(bomber.mode).toBe('hunting')
  })
})

describe('B3 — rampe d’agression : 60 s de prudence, puis plus de retraite', () => {
  it('évite encore ses bombes après 1 s (1 tick < 60 s)', () => {
    const bomber = bomberAdaptatif(1, 1, 'retreating')
    const deps = fakeDeps({ isNearOwnBombs: vi.fn(() => true) })

    updateAdaptiveBomber(bomber, state, DT, deps)

    expect(deps.avoidOwnBombs).toHaveBeenCalledOnce()
    expect(bomber.mode).toBe('retreating')
    expect(bomber.brain.time).toBe(DT)
  })

  it('reprend la chasse après 60 s, même proche de ses bombes', () => {
    const bomber = bomberAdaptatif(1, 1, 'retreating')
    const deps = fakeDeps({ isNearOwnBombs: vi.fn(() => true) })

    for (let t = 0; t < 60; t += 1) updateAdaptiveBomber(bomber, state, DT, deps)

    // 59 ticks en retrait (t < 60 s) ; au 60ᵉ l'horloge atteint 60 s :
    // le Bomber est immunisé de toute façon, la retraite ne sert plus à
    // rien.
    expect(deps.avoidOwnBombs).toHaveBeenCalledTimes(59)
    expect(bomber.mode).toBe('hunting')
  })

  it('sort de la retraite immédiatement s’il n’est plus près de ses bombes', () => {
    const bomber = bomberAdaptatif(1, 1, 'retreating')
    const deps = fakeDeps({ isNearOwnBombs: vi.fn(() => false) })

    updateAdaptiveBomber(bomber, state, DT, deps)

    expect(bomber.mode).toBe('hunting')
    expect(deps.avoidOwnBombs).not.toHaveBeenCalled()
  })
})

describe('non-régression : sans observation utile, l’adaptatif est la base', () => {
  it('joueur immobile hors du souffle : mêmes approches, pas de bombe', () => {
    const adaptif = bomberAdaptatif(1, 1)
    const base = bomberDeBase(1, 1)
    const depsAdaptif = fakeDeps()
    const depsBase = fakeDeps()

    for (let t = 0; t < 5; t += 1) {
      updateAdaptiveBomber(adaptif, state, DT, depsAdaptif)
      updateBomber(base, state, DT, depsBase)
    }

    expect(depsAdaptif.moveTowards).toHaveBeenCalledTimes(5)
    expect(depsBase.moveTowards).toHaveBeenCalledTimes(5)
    expect(depsAdaptif.placeBomb).not.toHaveBeenCalled()
    expect(depsBase.placeBomb).not.toHaveBeenCalled()
    expect(adaptif.mode).toBe(base.mode)
  })
})
