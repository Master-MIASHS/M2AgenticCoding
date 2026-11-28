/**
 * Tests du Gardien adaptatif — équipe Bots/IA
 *
 * Ce que ces tests figurent :
 *  - priorité : le bouclier face au joueur — le pivot précède tout,
 *         même avec le bouclier cassé ;
 *  - S1 — Discipline selon l'état du bouclier : PLEIN → avance vers
 *         le joueur ; ENDOMMAGÉ → tient position (idle) au lieu de
 *         continuer à avancer endommagé comme la base ;
 *  - S2 — Joueur fonceur : si le joueur s'approche VITE (observation
 *         partagée : closing + vitesse ≥ seuil), le gardien recule
 *         PLUS TÔT — un joueur lent ne déclenche pas le recul ;
 *  - S3 — Recul opposé : le recul s'effectue dans la direction
 *         OPPOSÉE au joueur (le bouclier reste face à lui) ;
 *  - non-régression : bouclier plein, l'adaptatif décide comme la
 *         base (`decideGuardianAction`).
 *
 * `decideAdaptiveGuardianAction` est pure (état + position du
 * joueur) : l'observation partagée (brain.player) s'accumule entre
 * les appels — c'est ce qui rend la détection « fonceur » possible.
 */

import { describe, expect, it } from 'vitest'

import {
  createGuardian,
  decideGuardianAction,
} from '../strategies/gardienBot'
import {
  createAdaptiveGuardianBrain,
  decideAdaptiveGuardianAction,
} from '../strategies/AdaptiveGardienBot'
import type { AdaptiveGuardianState } from '../strategies/AdaptiveGardienBot'

/** Aléa déterministe : renvoie toujours la même valeur. */
const fixedRandom = (value: number) => () => value

/** Gardien adaptatif ; la direction est TOUJOURS imposée (createGuardian tire au sort). */
function gardienAdaptatif(
  x: number,
  y: number,
  direction: { dx: number; dy: number } = { dx: 1, dy: 0 },
): AdaptiveGuardianState {
  return {
    ...createGuardian(x, y, fixedRandom(0)),
    direction: { ...direction },
    brain: createAdaptiveGuardianBrain(),
    variant: 'adaptative',
  }
}

describe('garde-fous et priorité du pivot', () => {
  it('reste inactif quand il est mort', () => {
    const gardien = { ...gardienAdaptatif(5, 5), isDead: true }

    expect(decideAdaptiveGuardianAction(gardien, { x: 3, y: 5 })).toEqual({ type: 'idle' })
  })

  it('pivote vers le joueur avant tout le reste', () => {
    const gardien = gardienAdaptatif(5, 5, { dx: 1, dy: 0 }) // face à droite, joueur à gauche

    expect(decideAdaptiveGuardianAction(gardien, { x: 3, y: 5 })).toEqual({
      type: 'rotate',
      direction: { dx: -1, dy: 0 },
    })
  })

  it('pivote même avec le bouclier cassé (le recul doit rester couvert)', () => {
    const gardien = gardienAdaptatif(5, 5, { dx: 1, dy: 0 })
    gardien.shieldHealth = 0

    expect(decideAdaptiveGuardianAction(gardien, { x: 3, y: 5 })).toEqual({
      type: 'rotate',
      direction: { dx: -1, dy: 0 },
    })
  })
})

describe('S1 — discipline selon l’état du bouclier', () => {
  it('bouclier PLEIN : avance vers le joueur (pression du tank)', () => {
    const gardien = gardienAdaptatif(5, 5, { dx: 1, dy: 0 }) // bouclier plein par défaut

    expect(decideAdaptiveGuardianAction(gardien, { x: 7, y: 5 })).toEqual({
      type: 'move',
      direction: { dx: 1, dy: 0 },
    })
  })

  it('bouclier ENDOMMAGÉ : tient position (idle) au lieu d’avancer', () => {
    const gardien = gardienAdaptatif(5, 5, { dx: 1, dy: 0 })
    gardien.shieldHealth = 1
    const joueur = { x: 7, y: 5 } // immobile : jamais « fonceur »

    for (let t = 0; t < 4; t += 1) {
      expect(decideAdaptiveGuardianAction(gardien, joueur)).toEqual({ type: 'idle' })
    }
  })

  it('la base, elle, continue d’avancer endommagée', () => {
    const gardien = gardienAdaptatif(5, 5, { dx: 1, dy: 0 })
    gardien.shieldHealth = 1

    // decideGuardianAction ne regarde pas le bouclier : 4 ticks = 4 avancées.
    for (let t = 0; t < 4; t += 1) {
      expect(decideGuardianAction(gardien, { x: 7, y: 5 })).toEqual({
        type: 'move',
        direction: { dx: 1, dy: 0 },
      })
    }
  })
})

describe('S2 — joueur fonceur : recul anticipé', () => {
  it('bouclier endommagé + joueur qui fonce VITE : recule', () => {
    const gardien = gardienAdaptatif(5, 5, { dx: 1, dy: 0 })
    gardien.shieldHealth = 1

    // 1er tick : une seule observation → pas de verdict.
    expect(decideAdaptiveGuardianAction(gardien, { x: 9, y: 5 })).toEqual({ type: 'idle' })

    // 2ᵉ tick : le joueur a couvert 2 cases → vitesse 2 ≥ 0,75 et il
    // s'approche → recul anticipé, avant que le bouclier ne casse.
    expect(decideAdaptiveGuardianAction(gardien, { x: 7, y: 5 })).toEqual({
      type: 'move',
      direction: { dx: -1, dy: 0 },
    })
  })

  it('un joueur qui s’approche lentement ne déclenche pas le recul', () => {
    const gardien = gardienAdaptatif(5, 5, { dx: 1, dy: 0 })
    gardien.shieldHealth = 1

    // (9,5) ×3 puis (7,5) : vitesse 2/3 ≈ 0,67 < 0,75 — trop lent pour
    // passer pour un fonceur : le gardien tient position.
    for (const position of [
      { x: 9, y: 5 },
      { x: 9, y: 5 },
      { x: 9, y: 5 },
      { x: 7, y: 5 },
    ]) {
      expect(decideAdaptiveGuardianAction(gardien, position)).toEqual({ type: 'idle' })
    }
  })
})

describe('S3 — recul en direction opposée', () => {
  it('bouclier CASSÉ : recule dans la direction opposée au joueur', () => {
    const gardien = gardienAdaptatif(5, 5, { dx: 1, dy: 0 })
    gardien.shieldHealth = 0

    expect(decideAdaptiveGuardianAction(gardien, { x: 7, y: 5 })).toEqual({
      type: 'move',
      direction: { dx: -1, dy: 0 },
    })
  })

  it('le recul est opposé dans n’importe quelle orientation', () => {
    const gardien = gardienAdaptatif(5, 5, { dx: 0, dy: 1 }) // face en bas
    gardien.shieldHealth = 0

    // Le joueur est en bas : on recule vers le haut, le bouclier reste
    // face à lui.
    expect(decideAdaptiveGuardianAction(gardien, { x: 5, y: 7 })).toEqual({
      type: 'move',
      direction: { dx: 0, dy: -1 },
    })
  })
})

describe('non-régression : bouclier plein, l’adaptatif est la base', () => {
  it('avance vers le joueur qui s’approche, comme decideGuardianAction', () => {
    const adaptif = gardienAdaptatif(5, 5, { dx: 1, dy: 0 })
    const base = gardienAdaptatif(5, 5, { dx: 1, dy: 0 })

    for (const position of [
      { x: 9, y: 5 },
      { x: 7, y: 5 },
    ]) {
      expect(decideAdaptiveGuardianAction(adaptif, position)).toEqual(
        decideGuardianAction(base, position),
      )
    }
  })
})
