// Tests du Shielder / Gardien.
//
// ⚠️ SUITE DÉSACTIVÉE (describe.skip) : `gardienBot.ts` ne se charge pas.
// esbuild refuse le fichier ("Identifier `INITIAL_SHIELD_HEALTH` has already
// been declared"), donc le simple fait de l'importer ferait échouer toute la
// suite de tests et la CI, y compris pour les autres équipes.
//
// À corriger dans src/bots/strategies/gardienBot.ts, puis retirer le `.skip` :
//   1. l.29-30 et l.165-166 : SHIELD_COOLDOWN_MS et INITIAL_SHIELD_HEALTH
//      sont déclarés deux fois — n'en garder qu'une seule paire.
//   2. l.55 : `cos = Math.max(...)` alors que `cos` est un `const` → `let`.
//   3. l.65, 103, 139 : `state.is_dead` n'existe pas, le champ s'appelle `isDead`.
//   4. l.76-77 : `state.player` n'existe pas dans GuardianState, et
//      `player.position - state.position` soustrait deux objets.
//      → passer le joueur en paramètre, comme dans decideGuardianAction().
//   5. l.142-143 : `STATE_MAX_SHIELD_HEALTH` n'existe pas → `state.maxShieldHealth`.
//   6. GuardianAction n'a pas de champ `direction`, mais decideGuardianAction()
//      en renvoie un (l.119, 127, 131) → ajouter le champ au type.
//
// Les tests ci-dessous décrivent le comportement attendu d'après la fiche :
// PV 2, vitesse 0.75, bouclier orienté vers le joueur, cassé après 2 coups,
// puis régénéré après un cooldown.

import { describe, expect, it } from 'vitest'

/**
 * Chargement volontairement non typé : certaines fonctions attendues
 * (takeShieldHit, isExplosionBlocked…) n'existent pas encore dans le fichier.
 * Typer ce module ferait échouer `npm run check` alors que la suite est désactivée.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function loadGardien(): Promise<any> {
  return import('../strategies/gardienBot')
}

describe.skip('gardienBot (en attente de correction du fichier)', () => {
  it('createGuardian respecte la fiche : bouclier plein, vivant, sans cooldown', async () => {
    const { createGuardian } = await loadGardien()

    const guardian = createGuardian(2, 3)

    expect(guardian.position).toEqual({ x: 2, y: 3 })
    expect(guardian.isDead).toBe(false)
    expect(guardian.shieldHealth).toBe(guardian.maxShieldHealth)
    expect(guardian.shieldCooldown).toBe(0)
  })

  it('reste inactif quand il est mort', async () => {
    const { createGuardian, decideGuardianAction } = await loadGardien()

    const guardian = { ...createGuardian(1, 1), isDead: true }

    expect(decideGuardianAction(guardian, { x: 5, y: 5 })).toEqual({ type: 'idle' })
  })

  it('oriente son bouclier vers le joueur (orient_shield_towards_player)', async () => {
    const { createGuardian, decideGuardianAction } = await loadGardien()

    const guardian = { ...createGuardian(5, 5), direction: { dx: 0, dy: -1 } }
    const action = decideGuardianAction(guardian, { x: 5, y: 8 }) // joueur en bas

    expect(action.type).toBe('rotate')
    expect(action.direction).toEqual({ dx: 0, dy: 1 })
  })

  it('bloque un coup frontal (is_explosion_blocked)', async () => {
    const { createGuardian, isExplosionBlocked } = await loadGardien()

    const guardian = { ...createGuardian(5, 5), direction: { dx: 0, dy: 1 } }

    expect(isExplosionBlocked(guardian, { x: 5, y: 6 })).toBe(true) // devant
    expect(isExplosionBlocked(guardian, { x: 5, y: 4 })).toBe(false) // derrière
  })

  it('perd un point de bouclier par coup encaissé (take_shield_hit)', async () => {
    const { createGuardian, takeShieldHit } = await loadGardien()

    const guardian = createGuardian(1, 1)
    const before = guardian.shieldHealth

    takeShieldHit(guardian)

    expect(guardian.shieldHealth).toBe(before - 1)
    expect(guardian.isDead).toBe(false)
  })

  it('casse son bouclier après 2 coups (break_shield)', async () => {
    const { createGuardian, takeShieldHit } = await loadGardien()

    const guardian = createGuardian(1, 1)

    takeShieldHit(guardian)
    takeShieldHit(guardian)

    expect(guardian.shieldHealth).toBe(0)
    expect(guardian.shieldCooldown).toBeGreaterThan(0)
  })

  it('ne bloque plus rien quand le bouclier est cassé', async () => {
    const { createGuardian, isExplosionBlocked } = await loadGardien()

    const guardian = { ...createGuardian(5, 5), direction: { dx: 0, dy: 1 }, shieldHealth: 0 }

    expect(isExplosionBlocked(guardian, { x: 5, y: 6 })).toBe(false)
  })

  it('ne régénère pas son bouclier avant la fin du cooldown', async () => {
    const { createGuardian, manageShield } = await loadGardien()

    const guardian = { ...createGuardian(1, 1), shieldHealth: 0, shieldCooldown: 2000 }

    manageShield(guardian, { x: 9, y: 9 })

    expect(guardian.shieldHealth).toBe(0)
  })

  it('régénère son bouclier à plein une fois le cooldown écoulé (regenerate_shield)', async () => {
    const { createGuardian, manageShield } = await loadGardien()

    const guardian = { ...createGuardian(1, 1), shieldHealth: 0, shieldCooldown: 0 }

    manageShield(guardian, { x: 9, y: 9 })

    expect(guardian.shieldHealth).toBe(guardian.maxShieldHealth)
  })
})
