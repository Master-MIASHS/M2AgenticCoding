/**
 * Tests du Gardien — équipe Bots/IA
 *
 * Couvre les deux bugs relevés en revue de la PR #141 :
 *   - `isExplosionBlocked` dottait avec le vecteur inversé, donc le
 *     bouclier bloquait DERRIÈRE et pas DEVANT (les 4 orientations
 *     sont testées ici, comme demandé) ;
 *   - le cooldown ne démarrait qu'à la rupture du bouclier, si bien
 *     que `manageShield` annulait le premier coup au tick suivant et
 *     que la règle « encaisse 2 coups puis se brise » était
 *     inapplicable.
 */

import { describe, expect, it } from 'vitest'

import {
  changeDirection,
  createGuardian,
  decideGuardianAction,
  isExplosionBlocked,
  manageShield,
  takeShieldHit,
  tickShieldCooldown,
} from '../strategies/gardienBot'

/** Aléa déterministe : renvoie toujours la même valeur. */
const fixedRandom = (value: number) => () => value

/** Les 4 orientations cardinales, en vecteurs. */
const ORIENTATIONS = [
  ['droite', { dx: 1, dy: 0 }],
  ['gauche', { dx: -1, dy: 0 }],
  ['haut', { dx: 0, dy: -1 }],
  ['bas', { dx: 0, dy: 1 }],
] as const

/* ================================================================
 * BOUCLIER — ORIENTATION
 * ================================================================ */

describe('isExplosionBlocked — les 4 orientations', () => {
  it.each(ORIENTATIONS)('orienté %s : bloque DEVANT', (_name, direction) => {
    const guardian = createGuardian(5, 5)
    guardian.direction = { ...direction }

    const devant = { x: 5 + direction.dx, y: 5 + direction.dy }
    expect(isExplosionBlocked(guardian, devant)).toBe(true)
  })

  it.each(ORIENTATIONS)('orienté %s : ne bloque PAS derrière', (_name, direction) => {
    const guardian = createGuardian(5, 5)
    guardian.direction = { ...direction }

    const derriere = { x: 5 - direction.dx, y: 5 - direction.dy }
    expect(isExplosionBlocked(guardian, derriere)).toBe(false)
  })

  it.each(ORIENTATIONS)('orienté %s : ne bloque PAS sur le flanc', (_name, direction) => {
    const guardian = createGuardian(5, 5)
    guardian.direction = { ...direction }

    // Vecteur perpendiculaire à la direction.
    const flanc = { x: 5 + direction.dy, y: 5 + direction.dx }
    expect(isExplosionBlocked(guardian, flanc)).toBe(false)
  })

  it('bloque une explosion sur sa propre case', () => {
    const guardian = createGuardian(3, 3)
    expect(isExplosionBlocked(guardian, { x: 3, y: 3 })).toBe(true)
  })

  it('ne bloque pas une explosion en diagonale, même devant', () => {
    const guardian = createGuardian(5, 5)
    guardian.direction = { dx: 1, dy: 0 }

    expect(isExplosionBlocked(guardian, { x: 6, y: 6 })).toBe(false)
  })

  it('ne bloque plus rien quand le bouclier est tombé', () => {
    const guardian = createGuardian(5, 5)
    guardian.direction = { dx: 1, dy: 0 }
    guardian.shieldHealth = 0

    expect(isExplosionBlocked(guardian, { x: 6, y: 5 })).toBe(false)
  })

  it('ne bloque plus rien quand le gardien est mort', () => {
    const guardian = createGuardian(5, 5)
    guardian.direction = { dx: 1, dy: 0 }
    guardian.isDead = true

    expect(isExplosionBlocked(guardian, { x: 6, y: 5 })).toBe(false)
  })
})

/* ================================================================
 * BOUCLIER — DÉGÂTS ET RÉGÉNÉRATION
 * ================================================================ */

describe('cycle du bouclier', () => {
  it('démarre avec un bouclier plein de 2 points', () => {
    const guardian = createGuardian(1, 1)
    expect(guardian.shieldHealth).toBe(2)
    expect(guardian.maxShieldHealth).toBe(2)
    expect(guardian.shieldCooldown).toBe(0)
  })

  it('arme le cooldown dès le PREMIER coup', () => {
    const guardian = createGuardian(1, 1)
    takeShieldHit(guardian)

    expect(guardian.shieldHealth).toBe(1)
    // C'était le bug : le cooldown restait à 0 tant que le bouclier tenait.
    expect(guardian.shieldCooldown).toBeGreaterThan(0)
  })

  it('ne régénère pas le premier coup au tick suivant', () => {
    const guardian = createGuardian(1, 1)
    takeShieldHit(guardian)
    manageShield(guardian)

    // Avant correction, le bouclier remontait ici à 2 et ne cassait jamais.
    expect(guardian.shieldHealth).toBe(1)
  })

  it('se brise bien au bout de 2 coups', () => {
    const guardian = createGuardian(1, 1)

    takeShieldHit(guardian)
    manageShield(guardian)
    takeShieldHit(guardian)
    manageShield(guardian)

    expect(guardian.shieldHealth).toBe(0)
  })

  it('régénère seulement après le cooldown écoulé', () => {
    const guardian = createGuardian(1, 1)
    takeShieldHit(guardian)
    takeShieldHit(guardian)
    expect(guardian.shieldHealth).toBe(0)

    tickShieldCooldown(guardian, 1999)
    manageShield(guardian)
    expect(guardian.shieldHealth).toBe(0)

    tickShieldCooldown(guardian, 1)
    manageShield(guardian)
    expect(guardian.shieldHealth).toBe(2)
    expect(guardian.shieldCooldown).toBe(0)
  })

  it('ne descend jamais sous zéro', () => {
    const guardian = createGuardian(1, 1)
    for (let hit = 0; hit < 5; hit += 1) takeShieldHit(guardian)

    expect(guardian.shieldHealth).toBe(0)
  })

  it('ignore les coups et la régénération quand le gardien est mort', () => {
    const guardian = createGuardian(1, 1)
    guardian.isDead = true

    takeShieldHit(guardian)
    expect(guardian.shieldHealth).toBe(2)

    guardian.shieldHealth = 0
    manageShield(guardian)
    expect(guardian.shieldHealth).toBe(0)
  })

  it('ne laisse pas le cooldown devenir négatif', () => {
    const guardian = createGuardian(1, 1)
    takeShieldHit(guardian)
    tickShieldCooldown(guardian, 99999)

    expect(guardian.shieldCooldown).toBe(0)
  })
})

/* ================================================================
 * DÉPLACEMENT ET ALÉA INJECTÉ
 * ================================================================ */

describe('déplacement du gardien', () => {
  it('crée un gardien déterministe quand l’aléa est injecté', () => {
    const a = createGuardian(2, 2, fixedRandom(0))
    const b = createGuardian(2, 2, fixedRandom(0))

    expect(a.direction).toEqual(b.direction)
  })

  it('change de direction de façon déterministe avec l’aléa injecté', () => {
    const guardian = createGuardian(2, 2, fixedRandom(0))
    const first = changeDirection(guardian, fixedRandom(0.99))
    const second = changeDirection(guardian, fixedRandom(0.99))

    expect(first).toEqual(second)
  })

  it('reste inactif quand il est mort', () => {
    const guardian = createGuardian(2, 2)
    guardian.isDead = true

    expect(decideGuardianAction(guardian, { x: 5, y: 5 }).type).toBe('idle')
  })
})
