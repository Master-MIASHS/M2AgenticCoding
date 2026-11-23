/**
 * Tests du Tracker adaptatif — équipe Bots/IA
 *
 * Ce que ces tests figurent :
 *  - T1 — Boost dynamique : brain vierge → règle de la base ;
 *         joueur rapide → boost renforcé 1.75 à plus longue portée ;
 *         joueur lent/campé → pas de boost de loin ;
 *  - T2 — le BFS vise la position du joueur (prédictive si trajectoire
 *         droite — la prédiction elle-même est couverte par
 *         observation.test.ts) ;
 *  - T3 — joueur injoignable → approche gloutonne au lieu d'attendre ;
 *  - non-régression : brain vierge → même décision que
 *         TrackerBotStrategy (direction ET vitesse).
 */

import { describe, expect, it } from 'vitest'

import type { BotEntity, BotGameState } from '../../../types/BotStrategy'
import { TileType } from '../../../types/Map'
import type { GameMap, Tile } from '../../../types/Map'
import type { Position } from '../../../types/Position'
import { createTracker, TrackerBotStrategy } from '../strategies/trackerBot'
import {
  AdaptiveTrackerBotStrategy,
  createAdaptiveTracker,
  decideAdaptiveTrackerAction,
} from '../strategies/AdaptiveTrackerBot'

/** Carte rectangulaire : murs sur le pourtour + murs intérieurs optionnels. */
function carte(width: number, height: number, murs: readonly Position[] = []): GameMap {
  const tiles: Tile[][] = Array.from({ length: height }, (_, y) =>
    Array.from({ length: width }, (_, x) =>
      x === 0 || x === width - 1 || y === 0 || y === height - 1
        ? TileType.WALL
        : TileType.FLOOR,
    ),
  )
  for (const { x, y } of murs) tiles[y][x] = TileType.WALL
  return { width, height, tiles, spawnPoints: [] }
}

function etat(map: GameMap, joueur: Position | null, monstres: BotEntity[]): BotGameState {
  return {
    map,
    players: joueur ? [{ id: 'humain', position: joueur, alive: true }] : [],
    monsters: monstres,
    tick: 0,
  }
}

it('ne décide rien pour un traqueur mort ou introuvable', () => {
  const mort = { ...createTracker('mort', { x: 2, y: 2 }), alive: false }
  const state = etat(carte(5, 5), { x: 4, y: 4 }, [mort])
  expect(AdaptiveTrackerBotStrategy.decide(state, 'mort')).toEqual({
    monsterId: 'mort',
    direction: 'none',
    speed: 1,
  })
  expect(AdaptiveTrackerBotStrategy.decide(state, 'inconnu')).toEqual({
    monsterId: 'inconnu',
    direction: 'none',
    speed: 1,
  })
})

it('patrouille aléatoirement sans joueur vivant (aléa injecté)', () => {
  const tracker = createAdaptiveTracker('t', { x: 2, y: 2 })
  const state = etat(carte(5, 5), null, [tracker])
  expect(decideAdaptiveTrackerAction(tracker.brain, state, 't', () => 0).direction).toBe('up')
  expect(decideAdaptiveTrackerAction(tracker.brain, state, 't', () => 0.99).direction).toBe('left')
})

it('contourne le mur par BFS vers le joueur (brain vierge : vitesse de la base)', () => {
  const map = carte(7, 5, [{ x: 3, y: 2 }])
  const tracker = createAdaptiveTracker('t', { x: 2, y: 2 })
  expect(AdaptiveTrackerBotStrategy.decide(etat(map, { x: 4, y: 2 }, [tracker]), 't')).toEqual({
    monsterId: 't',
    direction: 'up',
    speed: 1.5,
  })
})

describe('T1 — boost dynamique', () => {
  it('au tout premier tick (aucun historique), la règle de la base s’applique', () => {
    const map = carte(11, 5)
    const proche = createAdaptiveTracker('t1', { x: 1, y: 1 })
    const loin = createAdaptiveTracker('t2', { x: 1, y: 1 })
    expect(AdaptiveTrackerBotStrategy.decide(etat(map, { x: 4, y: 1 }, [proche]), 't1').speed).toBe(1.5)
    expect(AdaptiveTrackerBotStrategy.decide(etat(map, { x: 6, y: 1 }, [loin]), 't2').speed).toBe(1)
  })

  it('un joueur rapide déclenche le boost renforcé 1.75 à plus longue portée', () => {
    const map = carte(11, 5)
    const tracker = createAdaptiveTracker('t', { x: 1, y: 1 })

    const vitesses: number[] = []
    for (const pos of [
      { x: 3, y: 1 },
      { x: 4, y: 1 },
      { x: 5, y: 1 },
    ]) {
      vitesses.push(decideAdaptiveTrackerAction(tracker.brain, etat(map, pos, [tracker]), 't').speed)
    }

    // Tick 1 : aucun historique → règle de la base (dist 2 ≤ 4 → 1.5).
    // Tick 2 : la vitesse mesurée (1 case/tick ≥ 0.75) déclare le profil
    // « joueur rapide » → boost 1.75 dès la distance ≤ 6 (ici 3 puis 4).
    expect(vitesses).toEqual([1.5, 1.75, 1.75])
  })

  it('un joueur lent / campé ne déclenche pas le boost de loin', () => {
    const map = carte(11, 5)
    const tracker = createAdaptiveTracker('t', { x: 1, y: 1 })

    const vitesses: number[] = []
    for (let t = 0; t < 4; t += 1) {
      vitesses.push(
        decideAdaptiveTrackerAction(tracker.brain, etat(map, { x: 4, y: 1 }, [tracker]), 't').speed,
      )
    }

    // Tick 1 : aucun historique → règle de la base (dist 3 ≤ 4 → 1.5).
    // Tick 2 : la vitesse mesurée est 0 (profil lent/campé) → le boost
    // n'est accordé qu'à la distance ≤ 2 : 1.0 à la distance 3.
    expect(vitesses).toEqual([1.5, 1, 1, 1])
  })
})

describe('T3 — jamais d’attente', () => {
  it('joueur injoignable : le traqueur approche au lieu d’attendre (la base attend)', () => {
    // Mur vertical complet entre les deux : le BFS ne trouve aucun
    // chemin. La base attend (direction 'none') ; l'adaptatif prend le
    // meilleur pas glouton qui le rapproche.
    const map = carte(7, 7, [
      { x: 3, y: 1 },
      { x: 3, y: 2 },
      { x: 3, y: 3 },
      { x: 3, y: 4 },
      { x: 3, y: 5 },
    ])
    const adaptif = createAdaptiveTracker('ta', { x: 1, y: 2 })
    const base = createTracker('tb', { x: 1, y: 2 })
    const state = etat(map, { x: 5, y: 2 }, [adaptif, base])

    expect(AdaptiveTrackerBotStrategy.decide(state, 'ta')).toEqual({
      monsterId: 'ta',
      direction: 'right',
      speed: 1.5,
    })
    expect(TrackerBotStrategy.decide(state, 'tb')).toEqual({
      monsterId: 'tb',
      direction: 'none',
      speed: 1.5,
    })
  })
})

describe('non-régression : brain vierge, même décision que TrackerBotStrategy', () => {
  // Un mur intérieur pour couvrir le contournement BFS dans les deux
  // versions.
  const map = carte(7, 7, [{ x: 3, y: 3 }])
  const paires: readonly (readonly [Position, Position])[] = [
    [{ x: 2, y: 1 }, { x: 5, y: 1 }],
    [{ x: 2, y: 2 }, { x: 5, y: 5 }],
    [{ x: 4, y: 4 }, { x: 1, y: 1 }],
    [{ x: 1, y: 2 }, { x: 5, y: 2 }],
  ]

  it.each(paires)('traqueur %j, joueur %j : même décision que TrackerBotStrategy', (traqueur, joueur) => {
    const adaptif = createAdaptiveTracker('ta', { ...traqueur })
    const base = createTracker('tb', { ...traqueur })
    const state = etat(map, joueur, [adaptif, base])

    // Première décision (brain vierge) : la vitesse suit la règle de la
    // base et la visée reste sur la position réelle du joueur.
    const actionAdaptif = AdaptiveTrackerBotStrategy.decide(state, 'ta')
    const actionBase = TrackerBotStrategy.decide(state, 'tb')
    expect(actionAdaptif.direction).toBe(actionBase.direction)
    expect(actionAdaptif.speed).toBe(actionBase.speed)
  })
})
