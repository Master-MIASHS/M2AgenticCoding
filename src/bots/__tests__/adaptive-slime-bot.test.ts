/**
 * Tests du Slime adaptatif — équipe Bots/IA
 *
 * Ce que ces tests figurent :
 *  - A1 — Proximité du joueur : le slime ne réagit qu'à moins de
 *         6 cases (Manhattan) — au-delà, il déambule comme la base
 *         (l'observation n'est même pas alimentée) ;
 *  - A2 — Comportement du joueur : un joueur qui fuit en ligne
 *         droite (prévisible) est visé à sa position PRÉDITE — le
 *         lead est proportionnel à la vitesse mesurée ; un joueur
 *         immobile est visé à sa position réelle, même quand le
 *         slime s'éloigne ;
 *  - A3 — Environnement : si aucune direction franchissable ne
 *         rapproche du joueur (murs tout autour, ou l'unique case
 *         libre s'éloigne), le slime garde sa direction actuelle au
 *         lieu de buter contre le mur ;
 *  - non-régression : joueur hors de portée, l'adaptatif décide
 *         comme la base (`decideSlimeAction`).
 *
 * `decideAdaptiveSlimeAction` décide UNIQUEMENT de la direction
 * (comme la base) — elle ne déplace pas le slime ; dans les
 * scénarios multi-ticks, sa position reste fixe.
 */

import { describe, expect, it } from 'vitest'

import { createSlime, decideSlimeAction } from '../strategies/slimeBot'
import type { SlimeState } from '../strategies/slimeBot'
import {
  createAdaptiveSlimeBrain,
  decideAdaptiveSlimeAction,
} from '../strategies/AdaptiveSlimeBot'
import type {
  AdaptiveSlimeState,
  AdaptiveSlimeWorld,
} from '../strategies/AdaptiveSlimeBot'

/** Aléa déterministe. */
const fixedRandom = (value: number) => () => value

/** Slime adaptatif ; la direction est imposée explicitement (la base tire au sort). */
function slimeAdaptatif(
  x: number,
  y: number,
  direction: { dx: number; dy: number } = { dx: 1, dy: 0 },
): AdaptiveSlimeState {
  return {
    position: { x, y },
    direction: { ...direction },
    is_dead: false,
    brain: createAdaptiveSlimeBrain(),
    variant: 'adaptative',
  }
}

/** Le monde observé par le slime : le joueur (ou son absence) + franchissabilité optionnelle. */
function monde(
  position: { x: number; y: number } | null,
  isWalkable?: (pos: { x: number; y: number }) => boolean,
): AdaptiveSlimeWorld {
  return {
    player: position ? { ...position, alive: true } : null,
    ...(isWalkable ? { isWalkable } : {}),
  }
}

describe('garde-fous', () => {
  it('reste immobile quand il est mort', () => {
    const slime = { ...slimeAdaptatif(3, 3), is_dead: true }

    expect(decideAdaptiveSlimeAction(slime, monde({ x: 4, y: 3 }))).toEqual({ type: 'idle' })
  })

  it('garde sa direction quand il n’y a pas de joueur', () => {
    const slime = slimeAdaptatif(3, 3, { dx: 1, dy: 0 })

    expect(decideAdaptiveSlimeAction(slime, monde(null))).toEqual({
      type: 'move',
      direction: { dx: 1, dy: 0 },
    })
  })

  it('garde sa direction quand le joueur est mort', () => {
    const slime = slimeAdaptatif(3, 3, { dx: 0, dy: 1 })

    expect(decideAdaptiveSlimeAction(slime, { player: { x: 4, y: 3, alive: false } })).toEqual({
      type: 'move',
      direction: { dx: 0, dy: 1 },
    })
  })
})

describe('A1 — proximité : ne réagit qu’à moins de 6 cases', () => {
  it('un joueur à 7 cases n’attire pas : direction actuelle, pas d’observation', () => {
    const slime = slimeAdaptatif(3, 3, { dx: 0, dy: 1 })

    expect(decideAdaptiveSlimeAction(slime, monde({ x: 10, y: 3 }))).toEqual({
      type: 'move',
      direction: { dx: 0, dy: 1 },
    })
    // Hors de portée, l'observation partagée n'est même pas alimentée.
    expect(slime.brain.player.samples).toHaveLength(0)
  })

  it('un joueur à exactement 6 cases attire', () => {
    const slime = slimeAdaptatif(3, 3, { dx: 0, dy: 1 })

    // 6 = AGGRO_RANGE : l'approche gloutonne est à droite, la seule
    // case qui raccourcit la distance.
    expect(decideAdaptiveSlimeAction(slime, monde({ x: 9, y: 3 }))).toEqual({
      type: 'move',
      direction: { dx: 1, dy: 0 },
    })
  })
})

describe('A2 — visée selon le comportement du joueur', () => {
  it('un joueur immobile est visé à sa position réelle, même si le slime s’éloigne', () => {
    const slime = slimeAdaptatif(3, 3, { dx: 0, dy: 1 }) // il descend, loin du joueur

    expect(decideAdaptiveSlimeAction(slime, monde({ x: 7, y: 3 }))).toEqual({
      type: 'move',
      direction: { dx: 1, dy: 0 },
    })
  })

  it('la base, elle, continue de s’éloigner les yeux fermés', () => {
    const base: SlimeState = {
      ...createSlime(3, 3, fixedRandom(0)),
      direction: { dx: 0, dy: 1 },
    }

    expect(decideSlimeAction(base, fixedRandom(0.99))).toEqual({
      type: 'move',
      direction: { dx: 0, dy: 1 },
    })
  })

  it('un joueur qui fuit en ligne droite est visé à sa position PRÉDITE', () => {
    const slime = slimeAdaptatif(3, 3)
    const actions: ReturnType<typeof decideAdaptiveSlimeAction>[] = []

    // Le joueur court à droite, 1 case/tick : (2,5) → (3,5) → (4,5).
    for (const position of [
      { x: 2, y: 5 },
      { x: 3, y: 5 },
      { x: 4, y: 5 },
    ]) {
      actions.push(decideAdaptiveSlimeAction(slime, monde(position)))
    }

    // Ticks 1-2 : fenêtre insuffisante (1 puis 1 pas) → pas encore
    // « prévisible » → la visée est la position réelle. Tick 3 : 2 pas
    // en ligne droite à vitesse 1 → lead = 1 → visée (4+1, 5) = (5,5).
    // Vers (5,5), à droite (4,3) et en haut (3,4) valent tous deux 3
    // cases : l'axe dominant est l'HORIZONTAL → c'est à droite qui
    // l'emporte. Vers la position réelle (4,5), l'axe dominant serait
    // vertical et le slime irait en bas — c'est cette différence qui
    // prouve que le lead fonctionne.
    expect(actions).toEqual([
      { type: 'move', direction: { dx: 0, dy: 1 } },
      { type: 'move', direction: { dx: 0, dy: 1 } },
      { type: 'move', direction: { dx: 1, dy: 0 } },
    ])
  })
})

describe('A3 — environnement : ne pas buter contre le mur', () => {
  it('murs de tous côtés : garde sa direction actuelle', () => {
    const slime = slimeAdaptatif(3, 3, { dx: 1, dy: 0 })

    expect(decideAdaptiveSlimeAction(slime, monde({ x: 5, y: 3 }, () => false))).toEqual({
      type: 'move',
      direction: { dx: 1, dy: 0 },
    })
  })

  it('l’unique case libre éloigne du joueur : garde sa direction actuelle', () => {
    const slime = slimeAdaptatif(3, 3, { dx: 1, dy: 0 })
    // Seule la case du haut est franchissable, mais elle rallonge la
    // distance au joueur (3 ≥ 2).
    const isWalkable = (p: { x: number; y: number }) => p.x === 3 && p.y === 2

    expect(decideAdaptiveSlimeAction(slime, monde({ x: 5, y: 3 }, isWalkable))).toEqual({
      type: 'move',
      direction: { dx: 1, dy: 0 },
    })
  })

  it('une case libre raccourcit la distance : on la prend (contrôle positif)', () => {
    const slime = slimeAdaptatif(3, 3, { dx: 1, dy: 0 })
    // La case de droite est murée ; en bas, la distance passe de 4 à 3.
    const isWalkable = (p: { x: number; y: number }) => !(p.x === 4 && p.y === 3)

    expect(decideAdaptiveSlimeAction(slime, monde({ x: 5, y: 5 }, isWalkable))).toEqual({
      type: 'move',
      direction: { dx: 0, dy: 1 },
    })
  })
})

describe('non-régression : hors de portée, l’adaptatif est la base', () => {
  it('un joueur à 9 cases : même décision que decideSlimeAction', () => {
    const adaptif = slimeAdaptatif(3, 3, { dx: 1, dy: 0 })
    const base: SlimeState = {
      ...createSlime(3, 3, fixedRandom(0)),
      direction: { dx: 1, dy: 0 },
    }

    expect(decideAdaptiveSlimeAction(adaptif, monde({ x: 12, y: 3 }))).toEqual(
      decideSlimeAction(base, fixedRandom(0.99)),
    )
  })
})
