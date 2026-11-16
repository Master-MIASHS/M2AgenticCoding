// Tests du Tracker / Traqueur.
// Les types du fichier sont locaux et non exportés : on construit donc
// l'état de jeu à la main, avec les mêmes formes (tiles en string[][]).

import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  TRACKER_DEFINITION,
  TRACKER_STATS,
  TRACKER_TYPE,
  TrackerBotStrategy,
  createTracker,
} from '../strategies/trackerBot'
import type { TrackerEntity } from '../strategies/trackerBot'

// Valeurs du contrat Core/Rules (types/Map.ts) — strings uppercase
const W = 'WALL'
const F = 'FLOOR'
const D = 'WALL_DESTRUCTIBLE'

/** Couloir horizontal de 9 cases de large, une seule ligne praticable (y = 1). */
function corridor() {
  return {
    width: 9,
    height: 3,
    spawnPoints: [],
    tiles: [
      [W, W, W, W, W, W, W, W, W],
      [W, F, F, F, F, F, F, F, W],
      [W, W, W, W, W, W, W, W, W],
    ],
  }
}

type Player = { id: string; position: { x: number; y: number }; alive: boolean }

function makeState(tracker: TrackerEntity, players: Player[] = [], map = corridor()) {
  return { map, players, monsters: [tracker], tick: 0 }
}

/** `decide` attend des types locaux non exportés : on caste au point d'appel. */
function decide(state: ReturnType<typeof makeState>, monsterId: string) {
  return TrackerBotStrategy.decide(state as never, monsterId)
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('createTracker', () => {
  it('respecte la fiche du tableau des ennemis', () => {
    const tracker = createTracker('t1', { x: 1, y: 1 })

    expect(tracker.type).toBe(TRACKER_TYPE)
    expect(tracker.difficulty).toBe('Moyen')
    expect(tracker.alive).toBe(true)
    expect(tracker.abilities).toEqual(['can_track_player'])
    expect(TRACKER_STATS).toEqual({
      speed: 1.0,
      hp: 1,
      damage: 1,
      dropRate: 0,
      canTrackPlayer: true,
    })
  })

  it('copie la position au lieu de la partager', () => {
    const spawn = { x: 2, y: 1 }
    const tracker = createTracker('t1', spawn)

    spawn.x = 99

    expect(tracker.position).toEqual({ x: 2, y: 1 })
  })
})

describe('TrackerBotStrategy — traque (can_track_player)', () => {
  it('ne bouge pas quand il est mort', () => {
    const tracker = { ...createTracker('t1', { x: 1, y: 1 }), alive: false }
    const state = makeState(tracker, [{ id: 'p1', position: { x: 4, y: 1 }, alive: true }])

    expect(decide(state, 't1')).toEqual({ monsterId: 't1', direction: 'none', speed: 1.0 })
  })

  it('ne bouge pas quand le monstre est inconnu', () => {
    const state = makeState(createTracker('t1', { x: 1, y: 1 }))

    expect(decide(state, 'inconnu').direction).toBe('none')
  })

  it('se dirige vers le joueur', () => {
    const tracker = createTracker('t1', { x: 1, y: 1 })
    const state = makeState(tracker, [{ id: 'p1', position: { x: 7, y: 1 }, alive: true }])

    expect(decide(state, 't1').direction).toBe('right')
  })

  it('change de sens quand le joueur est de l autre côté', () => {
    const tracker = createTracker('t1', { x: 5, y: 1 })
    const state = makeState(tracker, [{ id: 'p1', position: { x: 1, y: 1 }, alive: true }])

    expect(decide(state, 't1').direction).toBe('left')
  })

  it('vise le joueur vivant le plus proche et ignore les morts', () => {
    const tracker = createTracker('t1', { x: 4, y: 1 })
    const state = makeState(tracker, [
      { id: 'p1', position: { x: 1, y: 1 }, alive: true },
      { id: 'p2', position: { x: 5, y: 1 }, alive: false }, // plus proche, mais mort
    ])

    expect(decide(state, 't1').direction).toBe('left')
  })
})

describe('TrackerBotStrategy — update_speed_based_on_distance', () => {
  it('reste à 1.0 quand le joueur est loin (distance > 4)', () => {
    const tracker = createTracker('t1', { x: 1, y: 1 })
    const state = makeState(tracker, [{ id: 'p1', position: { x: 7, y: 1 }, alive: true }])

    expect(decide(state, 't1').speed).toBe(1.0)
  })

  it('accélère à 1.5 quand le joueur est proche (distance ≤ 4)', () => {
    const tracker = createTracker('t1', { x: 1, y: 1 })
    const state = makeState(tracker, [{ id: 'p1', position: { x: 4, y: 1 }, alive: true }])

    expect(decide(state, 't1').speed).toBe(1.5)
  })

  it('accélère pile au seuil de 4 cases', () => {
    const tracker = createTracker('t1', { x: 1, y: 1 })
    const atThreshold = makeState(tracker, [{ id: 'p1', position: { x: 5, y: 1 }, alive: true }])
    const justOver = makeState(tracker, [{ id: 'p1', position: { x: 6, y: 1 }, alive: true }])

    expect(decide(atThreshold, 't1').speed).toBe(1.5)
    expect(decide(justOver, 't1').speed).toBe(1.0)
  })
})

describe('TrackerBotStrategy — déplacements et collisions', () => {
  it('patrouille au hasard à vitesse normale quand aucun joueur ne reste', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)
    const tracker = createTracker('t1', { x: 4, y: 1 })

    const action = decide(makeState(tracker, []), 't1')

    expect(['left', 'right']).toContain(action.direction)
    expect(action.speed).toBe(1.0)
  })

  it('ne traverse pas les murs destructibles, contrairement au Ghost', () => {
    const map = corridor()
    map.tiles[1][2] = D // bloc destructible juste à droite du tracker
    const tracker = createTracker('t1', { x: 1, y: 1 })
    const state = makeState(tracker, [{ id: 'p1', position: { x: 7, y: 1 }, alive: true }], map)

    expect(decide(state, 't1').direction).toBe('none')
  })

  it('ne sort pas de la carte', () => {
    const tracker = createTracker('t1', { x: 1, y: 1 })
    const state = makeState(tracker, [{ id: 'p1', position: { x: 1, y: 0 }, alive: true }])

    // le joueur est dans le mur du haut : le tracker ne doit pas y aller
    expect(decide(state, 't1').direction).not.toBe('up')
  })
})

describe('TRACKER_DEFINITION', () => {
  it('expose le type, la fabrique et la stratégie', () => {
    expect(TRACKER_DEFINITION.type).toBe('tracker')
    expect(TRACKER_DEFINITION.strategy).toBe(TrackerBotStrategy)
    expect(TRACKER_DEFINITION.create('t9', { x: 3, y: 1 }).id).toBe('t9')
  })
})
