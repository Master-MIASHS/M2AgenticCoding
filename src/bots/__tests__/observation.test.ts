/**
 * Tests de l'observation partagée du joueur — équipe Bots/IA
 *
 * `observePlayer` est déterministe : même historique → même
 * observation. Ces tests figent les profils estimés (fuyard en ligne
 * droite, camp, fenêtre bornée, téléportation) sur lesquels les
 * ennemis adaptatifs (Ghost, Tracker) calent leurs adaptations.
 */

import { describe, expect, it } from 'vitest'

import type { Position } from '../../../types/Position'
import {
  createAdaptiveMemory,
  HISTORY_WINDOW,
  observePlayer,
  predictLead,
  predictPosition,
  type AdaptiveMemory,
  type PlayerObservation,
} from '../strategies/adaptive/observation'

function observation(partielle: Partial<PlayerObservation>): PlayerObservation {
  return {
    speed: 0,
    fleeing: false,
    closing: false,
    camping: false,
    predictable: false,
    dominantDirection: null,
    directionChanges: 0,
    movedInWindow: 0,
    ...partielle,
  }
}

/** Alimente la mémoire tick par tick et renvoie la dernière observation. */
function observer(
  positions: readonly Position[],
  self: Position,
): { observation: PlayerObservation; memory: AdaptiveMemory } {
  const memory = createAdaptiveMemory()
  let obs = observePlayer(memory, null, self)
  for (const pos of positions) obs = observePlayer(memory, pos, self)
  return { observation: obs, memory }
}

/* ================================================================
 * 1. OBSERVEPLAYER
 * ================================================================ */

describe('observePlayer', () => {
  it('renvoie une observation vide sans joueur vivant', () => {
    const { observation } = observer([], { x: 0, y: 0 })
    expect(observation.speed).toBe(0)
    expect(observation.dominantDirection).toBeNull()
    expect(observation.predictable).toBe(false)
  })

  it('une seule position ne permet pas encore de conclure', () => {
    const { observation } = observer([{ x: 2, y: 2 }], { x: 0, y: 0 })
    expect(observation.speed).toBe(0)
    expect(observation.dominantDirection).toBeNull()
  })

  it('reconnaît un joueur qui fuit en ligne droite', () => {
    const { observation } = observer(
      [
        { x: 2, y: 2 },
        { x: 3, y: 2 },
        { x: 4, y: 2 },
        { x: 5, y: 2 },
      ],
      { x: 0, y: 2 },
    )
    expect(observation.speed).toBe(1)
    expect(observation.fleeing).toBe(true)
    expect(observation.closing).toBe(false)
    expect(observation.predictable).toBe(true)
    expect(observation.dominantDirection).toBe('right')
    expect(observation.directionChanges).toBe(0)
    expect(observation.movedInWindow).toBe(3)
    expect(observation.camping).toBe(false)
  })

  it('reconnaît un joueur qui s’approche', () => {
    const { observation } = observer(
      [
        { x: 5, y: 2 },
        { x: 4, y: 2 },
        { x: 3, y: 2 },
      ],
      { x: 0, y: 2 },
    )
    expect(observation.closing).toBe(true)
    expect(observation.fleeing).toBe(false)
    expect(observation.dominantDirection).toBe('left')
  })

  it('reconnaît un joueur campé', () => {
    const { observation } = observer(
      [
        { x: 2, y: 2 },
        { x: 2, y: 2 },
        { x: 3, y: 2 },
        { x: 3, y: 2 },
        { x: 3, y: 2 },
      ],
      { x: 0, y: 0 },
    )
    expect(observation.camping).toBe(true)
    expect(observation.predictable).toBe(false)
    expect(observation.speed).toBeCloseTo(0.25)
    expect(observation.movedInWindow).toBe(1)
  })

  it('borne la fenêtre à HISTORY_WINDOW positions', () => {
    const positions: Position[] = []
    for (let i = 0; i < 20; i += 1) {
      positions.push(i % 2 === 0 ? { x: 2, y: 2 } : { x: 2, y: 3 })
    }

    const { observation, memory } = observer(positions, { x: 0, y: 0 })

    expect(memory.samples).toHaveLength(HISTORY_WINDOW)
    expect(observation.movedInWindow).toBe(HISTORY_WINDOW - 1)
    expect(observation.speed).toBe(1)
    expect(observation.directionChanges).toBe(HISTORY_WINDOW - 2)
  })

  it('efface la fenêtre sur une téléportation', () => {
    const { observation, memory } = observer(
      [
        { x: 2, y: 2 },
        { x: 3, y: 2 },
        { x: 4, y: 2 },
        { x: 5, y: 2 },
        { x: 6, y: 2 },
        { x: 20, y: 20 },
      ],
      { x: 0, y: 0 },
    )
    expect(memory.samples).toHaveLength(1)
    expect(observation.speed).toBe(0)
    expect(observation.dominantDirection).toBeNull()
    expect(observation.predictable).toBe(false)
  })
})

/* ================================================================
 * 2. PRÉDICTION
 * ================================================================ */

describe('predictPosition', () => {
  it('avance de `lead` cases le long de la direction', () => {
    expect(predictPosition({ x: 1, y: 1 }, 'right', 3)).toEqual({ x: 4, y: 1 })
    expect(predictPosition({ x: 1, y: 1 }, 'up', 2)).toEqual({ x: 1, y: -1 })
  })

  it('renvoie la position inchangée sans direction ni lead', () => {
    expect(predictPosition({ x: 1, y: 1 }, null, 3)).toEqual({ x: 1, y: 1 })
    expect(predictPosition({ x: 1, y: 1 }, 'down', 0)).toEqual({ x: 1, y: 1 })
  })
})

describe('predictLead', () => {
  it('n’anticipe pas un joueur imprévisible', () => {
    expect(predictLead(observation({ speed: 2 }))).toBe(0)
  })

  it('est proportionnel à la vitesse mesurée et à l’horizon', () => {
    const fuyard = observation({ speed: 2, predictable: true })
    expect(predictLead(fuyard, 1)).toBe(2)
    expect(predictLead(fuyard, 2)).toBe(4)
    expect(predictLead(observation({ speed: 1, predictable: true }))).toBe(1)
  })

  it('plafonne le lead pour rester proche du joueur', () => {
    expect(predictLead(observation({ speed: 2, predictable: true }), 10)).toBe(6)
  })
})
