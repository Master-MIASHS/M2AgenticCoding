/**
 * Tests du visualiseur (bot-visual.ts) — bouclier du Gardien
 *
 * La revue de la PR #190 a relevé que le visualiseur HTML réimplémentait
 * le bouclier avec le vecteur de direction inversé : le Gardien regardant
 * vers la droite ne bloquait pas une explosion venant de droite, tandis
 * qu'une explosion venant de gauche l'était. `damageGuardian` délègue
 * désormais aux fonctions réelles de gardienBot ; ces tests verrouillent
 * ce chemin de collage (reproduction exacte du cas signalé).
 */

import { describe, expect, it } from 'vitest'

import { damageGuardian } from '../bot-visual'
import { createGuardian } from '../strategies/gardienBot'
import type { GuardianState } from '../strategies/gardienBot'

/** Les 4 orientations cardinales, en vecteurs. */
const ORIENTATIONS = [
  ['droite', { dx: 1, dy: 0 }],
  ['gauche', { dx: -1, dy: 0 }],
  ['haut', { dx: 0, dy: -1 }],
  ['bas', { dx: 0, dy: 1 }],
] as const

/** Gardien au centre de la carte, orienté dans la direction donnée. */
function guardianFacing(dx: number, dy: number): GuardianState {
  const g = createGuardian(5, 5)
  g.direction = { dx, dy }
  return g
}

describe('damageGuardian — orientation du bouclier (revue PR #190)', () => {
  for (const [name, dir] of ORIENTATIONS) {
    it(`regardant vers la ${name} : bloque DEVANT, laisse passer DERRIÈRE`, () => {
      const g = guardianFacing(dir.dx, dir.dy)
      const devant = { x: g.position.x + dir.dx, y: g.position.y + dir.dy }
      const derriere = { x: g.position.x - dir.dx, y: g.position.y - dir.dy }

      expect(damageGuardian(g, devant)).toBe('blocked')
      expect(g.shieldHealth).toBe(1) // coup encaissé : 2 → 1

      expect(damageGuardian(g, derriere)).toBe('hit')
      expect(g.shieldHealth).toBe(1) // le coup dans le dos ne touche pas le bouclier
    })
  }

  it('bloque une explosion sur sa propre case', () => {
    const g = guardianFacing(1, 0)
    expect(damageGuardian(g, g.position)).toBe('blocked')
    expect(g.shieldHealth).toBe(1)
  })

  it('ne bloque pas un flanc', () => {
    const g = guardianFacing(1, 0) // regarde vers la droite
    const flanc = { x: g.position.x, y: g.position.y - 1 }
    expect(damageGuardian(g, flanc)).toBe('hit')
    expect(g.shieldHealth).toBe(2)
  })

  it('ne bloque pas une diagonale', () => {
    const g = guardianFacing(1, 0) // regarde vers la droite
    const diagonale = { x: g.position.x + 1, y: g.position.y - 1 }
    expect(damageGuardian(g, diagonale)).toBe('hit')
    expect(g.shieldHealth).toBe(2)
  })

  it('un bouclier à 0 PV ne bloque plus', () => {
    const g = guardianFacing(1, 0)
    g.shieldHealth = 0
    const devant = { x: g.position.x + 1, y: g.position.y }
    expect(damageGuardian(g, devant)).toBe('hit')
  })

  it('un gardien mort ne bloque plus', () => {
    const g = guardianFacing(1, 0)
    g.isDead = true
    const devant = { x: g.position.x + 1, y: g.position.y }
    expect(damageGuardian(g, devant)).toBe('hit')
  })

  it('encaisse 2 coups puis le bouclier se brise', () => {
    const g = guardianFacing(1, 0)
    const devant = { x: g.position.x + 1, y: g.position.y }
    expect(damageGuardian(g, devant)).toBe('blocked')
    expect(damageGuardian(g, devant)).toBe('blocked')
    expect(g.shieldHealth).toBe(0)
    expect(damageGuardian(g, devant)).toBe('hit')
  })
})
