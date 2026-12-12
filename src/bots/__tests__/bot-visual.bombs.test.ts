/**
 * Tests du visualiseur (bot-visual.ts) — ordre de détonation des bombes
 *
 * La revue de la PR #190 a relevé un décalage d'un tick : le simulateur
 * vérifiait le timer AVANT sa décrémentation (contrairement au Core),
 * si bien qu'une bombe posée avec un timer de 3 explosait un tick trop
 * tard. `stepBombs` délègue désormais au vrai `tick()` du Core
 * (décompte puis détonation) ; ces tests verrouillent la parité.
 */

import { describe, expect, it } from 'vitest'

import { createInitialState } from '../../core/state'
import { createEmptyMap } from '../../generation/grid'
import { BOMB_FUSION_TICKS } from '../../objects/config'
import { addBotBomb, stepBombs } from '../bot-visual'

/** État de jeu vierge, sans joueur, sur une carte 5×5. */
function freshState() {
  return createInitialState(createEmptyMap(5, 5), [])
}

describe('addBotBomb / stepBombs — parité avec le Core', () => {
  it('pose une bombe bot avec la mèche du visualiseur (timer 3)', () => {
    const s = addBotBomb(freshState(), 'slime', { x: 2, y: 2 }, 3)
    expect(s.bombs).toHaveLength(1)
    expect(s.bombs[0].ownerId).toBe('slime')
    expect(s.bombs[0].position).toEqual({ x: 2, y: 2 })
    expect(s.bombs[0].range).toBe(3)
    expect(s.bombs[0].timer).toBe(3)
    // Mèche lue dans la config centrale, pas une constante locale.
    expect(s.bombs[0].timer).toBe(BOMB_FUSION_TICKS)
    expect(s.explosions).toHaveLength(0)
  })

  it('explose exactement au 3e tick (décompte puis détonation)', () => {
    let s = addBotBomb(freshState(), 'slime', { x: 2, y: 2 }, 3)

    s = stepBombs(s)
    expect(s.bombs).toHaveLength(1)
    expect(s.bombs[0].timer).toBe(2)
    expect(s.explosions).toHaveLength(0)

    s = stepBombs(s)
    expect(s.bombs[0].timer).toBe(1)
    expect(s.explosions).toHaveLength(0)

    s = stepBombs(s)
    expect(s.bombs).toHaveLength(0)
    expect(s.explosions).toHaveLength(1)
  })

  it('renvoie le même état si la case est déjà occupée', () => {
    const s0 = addBotBomb(freshState(), 'slime', { x: 2, y: 2 }, 3)
    const s1 = addBotBomb(s0, 'bomber', { x: 2, y: 2 }, 3)
    expect(s1).toBe(s0)
    expect(s1.bombs).toHaveLength(1)
  })
})
