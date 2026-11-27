/**
 * Tests du Slime — équipe Bots/IA
 *
 * Le Slime est l'ennemi « Facile » : mouvement aléatoire à vitesse 1,
 * changement de direction au contact d'un mur, aucune bombe. Il ne
 * décide QUE d'une direction — l'avance et la validation reviennent au
 * Core.
 *
 * Ces tests sont possibles parce que l'aléa est désormais injecté
 * (`BotRandom`) au lieu d'un `Math.random()` appelé en dur : sans ça,
 * aucun comportement du Slime n'était reproductible.
 */

import { describe, expect, it } from 'vitest'

import { DIRECTION_VECTORS } from '../shared'
import {
  changeDirection,
  createSlime,
  decideDirection,
  decideSlimeAction,
} from '../strategies/slimeBot'
import type { SlimeState } from '../strategies/slimeBot'

/** Aléa déterministe. */
const fixedRandom = (value: number) => () => value

function slimeAt(x: number, y: number, direction?: { dx: number; dy: number }): SlimeState {
  return { position: { x, y }, direction, is_dead: false }
}

describe('createSlime', () => {
  it('place le slime et lui donne une direction', () => {
    const slime = createSlime(3, 4, fixedRandom(0))

    expect(slime.position).toEqual({ x: 3, y: 4 })
    expect(slime.is_dead).toBe(false)
    expect(DIRECTION_VECTORS).toContainEqual(slime.direction)
  })

  it('est reproductible avec le même aléa', () => {
    expect(createSlime(1, 1, fixedRandom(0.42))).toEqual(createSlime(1, 1, fixedRandom(0.42)))
  })

  it('donne des directions différentes selon l’aléa', () => {
    const premier = createSlime(1, 1, fixedRandom(0)).direction
    const dernier = createSlime(1, 1, fixedRandom(0.99)).direction

    expect(premier).not.toEqual(dernier)
  })
})

describe('decideDirection', () => {
  it('conserve la direction tant qu’elle existe', () => {
    const slime = slimeAt(2, 2, { dx: 1, dy: 0 })

    // Même avec un aléa qui pointerait ailleurs, le cap est gardé :
    // c'est au contrôleur de signaler le mur.
    expect(decideDirection(slime, fixedRandom(0.99))).toEqual({ dx: 1, dy: 0 })
  })

  it('tire une direction au démarrage quand il n’en a aucune', () => {
    const slime = slimeAt(2, 2)

    expect(DIRECTION_VECTORS).toContainEqual(decideDirection(slime, fixedRandom(0)))
  })

  it('reste immobile quand il est mort', () => {
    const slime = { ...slimeAt(2, 2, { dx: 1, dy: 0 }), is_dead: true }

    expect(decideDirection(slime)).toEqual({ dx: 0, dy: 0 })
  })
})

describe('changeDirection', () => {
  it('remplace la direction et la renvoie', () => {
    const slime = slimeAt(2, 2, { dx: 1, dy: 0 })
    const nouvelle = changeDirection(slime, fixedRandom(0))

    expect(slime.direction).toEqual(nouvelle)
    expect(DIRECTION_VECTORS).toContainEqual(nouvelle)
  })

  it('est le seul moyen de faire changer le slime de cap', () => {
    const slime = slimeAt(2, 2, { dx: 0, dy: 1 })
    const avant = { ...slime.direction! }

    decideDirection(slime, fixedRandom(0.99))
    expect(slime.direction).toEqual(avant)

    changeDirection(slime, fixedRandom(0))
    expect(slime.direction).not.toEqual(undefined)
  })
})

describe('decideSlimeAction', () => {
  it('renvoie un déplacement avec sa direction', () => {
    const slime = slimeAt(2, 2, { dx: -1, dy: 0 })
    const action = decideSlimeAction(slime)

    expect(action.type).toBe('move')
    expect(action.direction).toEqual({ dx: -1, dy: 0 })
  })

  it('renvoie "idle" quand il est mort', () => {
    const slime = { ...slimeAt(2, 2, { dx: 1, dy: 0 }), is_dead: true }

    expect(decideSlimeAction(slime)).toEqual({ type: 'idle' })
  })

  it('propage l’aléa injecté jusqu’à la direction tirée', () => {
    // Sans direction initiale, l'action doit dépendre de l'aléa reçu.
    const a = decideSlimeAction(slimeAt(2, 2), fixedRandom(0))
    const b = decideSlimeAction(slimeAt(2, 2), fixedRandom(0.99))

    expect(a.direction).not.toEqual(b.direction)
  })

  it('ne pose jamais de bombe', () => {
    // Le type d'action du Slime ne connaît que 'move' et 'idle' : la
    // fiche dit « ne pose pas de bombe », le typage le garantit.
    const action = decideSlimeAction(slimeAt(2, 2, { dx: 1, dy: 0 }))

    expect(['move', 'idle']).toContain(action.type)
  })
})
