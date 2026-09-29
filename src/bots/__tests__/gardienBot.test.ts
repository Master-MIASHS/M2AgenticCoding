// Tests du Shielder / Gardien.
//
// Les tests décrivent le comportement attendu d'après la fiche :
// bouclier orienté vers le joueur, cassé après 2 coups,
// puis régénéré après un cooldown.

import { describe, expect, it } from 'vitest'
import {
  createGuardian,
  decideGuardianAction,
  isExplosionBlocked,
  takeShieldHit,
  manageShield,
} from '../strategies/gardienBot'

describe('gardienBot', () => {
  it('createGuardian respecte la fiche : bouclier plein, vivant, sans cooldown', () => {
    const guardian = createGuardian(2, 3)

    expect(guardian.position).toEqual({ x: 2, y: 3 })
    expect(guardian.isDead).toBe(false)
    expect(guardian.shieldHealth).toBe(guardian.maxShieldHealth)
    expect(guardian.shieldCooldown).toBe(0)
  })

  it('reste inactif quand il est mort', () => {
    const guardian = { ...createGuardian(1, 1), isDead: true }

    expect(decideGuardianAction(guardian, { x: 5, y: 5 })).toEqual({ type: 'idle' })
  })

  it('oriente son bouclier vers le joueur (orient_shield_towards_player)', () => {
    const guardian = { ...createGuardian(5, 5), direction: { dx: 0, dy: -1 } }
    const action = decideGuardianAction(guardian, { x: 5, y: 8 }) // joueur en bas

    expect(action.type).toBe('rotate')
    expect(action.direction).toEqual({ dx: 0, dy: 1 })
  })

  it('bloque un coup frontal (is_explosion_blocked)', () => {
    const guardian = { ...createGuardian(5, 5), direction: { dx: 0, dy: 1 } }

    expect(isExplosionBlocked(guardian, { x: 5, y: 6 })).toBe(true) // devant
    expect(isExplosionBlocked(guardian, { x: 5, y: 4 })).toBe(false) // derrière
  })

  it('perd un point de bouclier par coup encaissé (take_shield_hit)', () => {
    const guardian = createGuardian(1, 1)
    const before = guardian.shieldHealth

    takeShieldHit(guardian)

    expect(guardian.shieldHealth).toBe(before - 1)
    expect(guardian.isDead).toBe(false)
  })

  it('casse son bouclier après 2 coups (break_shield)', () => {
    const guardian = createGuardian(1, 1)

    takeShieldHit(guardian)
    takeShieldHit(guardian)

    expect(guardian.shieldHealth).toBe(0)
    expect(guardian.shieldCooldown).toBeGreaterThan(0)
  })

  it('ne bloque plus rien quand le bouclier est cassé', () => {
    const guardian = { ...createGuardian(5, 5), direction: { dx: 0, dy: 1 }, shieldHealth: 0 }

    expect(isExplosionBlocked(guardian, { x: 5, y: 6 })).toBe(false)
  })

  it('ne régénère pas son bouclier avant la fin du cooldown', () => {
    const guardian = { ...createGuardian(1, 1), shieldHealth: 0, shieldCooldown: 2000 }

    manageShield(guardian, { x: 9, y: 9 })

    expect(guardian.shieldHealth).toBe(0)
  })

  it('régénère son bouclier à plein une fois le cooldown écoulé (regenerate_shield)', () => {
    const guardian = { ...createGuardian(1, 1), shieldHealth: 0, shieldCooldown: 0 }

    manageShield(guardian, { x: 9, y: 9 })

    expect(guardian.shieldHealth).toBe(guardian.maxShieldHealth)
  })
})
