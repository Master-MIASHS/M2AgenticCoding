// Tests du Slime / Blob.
// Ce bot utilise Math.random() : on le remplace par une valeur fixe (vi.spyOn)
// pour que les tests soient reproductibles.

import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  changeDirection,
  createSlime,
  decideDirection,
  decideSlimeAction,
} from '../strategies/slimeBot'
import type { SlimeState } from '../strategies/slimeBot'

const UP = { dx: 0, dy: -1 }
const DOWN = { dx: 0, dy: 1 }
const LEFT = { dx: -1, dy: 0 }
const RIGHT = { dx: 1, dy: 0 }

/** Force Math.random() : 0 → haut, 0.3 → bas, 0.6 → gauche, 0.9 → droite. */
function forceRandom(value: number) {
  vi.spyOn(Math, 'random').mockReturnValue(value)
}

function makeSlime(overrides: Partial<SlimeState> = {}): SlimeState {
  return { position: { x: 1, y: 1 }, direction: RIGHT, is_dead: false, ...overrides }
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('createSlime', () => {
  it('démarre vivant, à la position demandée, avec une direction', () => {
    forceRandom(0)

    const slime = createSlime(3, 4)

    expect(slime.position).toEqual({ x: 3, y: 4 })
    expect(slime.is_dead).toBe(false)
    expect(slime.direction).toEqual(UP)
  })
})

describe('decideDirection', () => {
  it('ne bouge plus quand il est mort', () => {
    expect(decideDirection(makeSlime({ is_dead: true }))).toEqual({ dx: 0, dy: 0 })
  })

  it('conserve sa direction tant qu elle est valide', () => {
    const slime = makeSlime({ direction: RIGHT })

    expect(decideDirection(slime)).toEqual(RIGHT)
    expect(decideDirection(slime)).toEqual(RIGHT)
  })

  it('tire une direction au hasard s il n en a pas encore', () => {
    forceRandom(0.6)

    expect(decideDirection(makeSlime({ direction: undefined }))).toEqual(LEFT)
  })
})

describe('changeDirection', () => {
  it('tire une nouvelle direction et la mémorise dans l état', () => {
    forceRandom(0.3)
    const slime = makeSlime({ direction: RIGHT })

    const newDir = changeDirection(slime)

    expect(newDir).toEqual(DOWN)
    expect(slime.direction).toEqual(DOWN)
  })

  it('couvre les 4 directions selon le tirage', () => {
    const slime = makeSlime()

    forceRandom(0)
    expect(changeDirection(slime)).toEqual(UP)
    forceRandom(0.3)
    expect(changeDirection(slime)).toEqual(DOWN)
    forceRandom(0.6)
    expect(changeDirection(slime)).toEqual(LEFT)
    forceRandom(0.9)
    expect(changeDirection(slime)).toEqual(RIGHT)
  })
})

describe('decideSlimeAction', () => {
  it('reste inactif quand il est mort', () => {
    expect(decideSlimeAction(makeSlime({ is_dead: true }))).toEqual({ type: 'idle' })
  })

  it('renvoie un déplacement dans sa direction courante', () => {
    expect(decideSlimeAction(makeSlime({ direction: LEFT }))).toEqual({
      type: 'move',
      direction: LEFT,
    })
  })

  it('ne pose jamais de bombe (aucune action de ce type)', () => {
    const action = decideSlimeAction(makeSlime())

    expect(['move', 'idle']).toContain(action.type)
  })
})

describe('scénario : le slime rebondit sur un mur', () => {
  it('garde sa direction, puis en change quand le contrôleur signale un mur', () => {
    const slime = makeSlime({ direction: RIGHT })

    // tick 1 et 2 : le déplacement est valide, il continue tout droit
    expect(decideDirection(slime)).toEqual(RIGHT)
    expect(decideDirection(slime)).toEqual(RIGHT)

    // tick 3 : le core répond Deplacement_valide() = false → le contrôleur fait pivoter le slime
    forceRandom(0)
    changeDirection(slime)

    expect(decideDirection(slime)).toEqual(UP)
  })
})
