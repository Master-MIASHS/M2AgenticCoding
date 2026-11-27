/**
 * Tests du Ghost adaptatif — équipe Bots/IA
 *
 * Ce que ces tests figurent :
 *  - G1 — Interception : un joueur qui fuit en ligne droite (prévisible)
 *         est visé à sa position PRÉDITE, pas à sa position actuelle ;
 *  - G2 — Repli BFS : quand le pas glouton stagne (cul-de-sac), le BFS
 *         partagé (`firstStepTowards`) prend le relais après
 *         BLOCKED_TICKS_FOR_BFS ticks ;
 *  - G3 — Patrouille : sans joueur vivant, pas aléatoire (aléa injecté)
 *         et remise à zéro du compteur de blocage ;
 *  - non-régression : sans historique d'observation, l'adaptatif décide
 *         exactement comme le Ghost de base (GhostBotStrategy).
 */

import { describe, expect, it } from 'vitest'

import type { BotEntity, BotGameState, BotDirection } from '../../../types/BotStrategy'
import { TileType } from '../../../types/Map'
import type { GameMap, Tile } from '../../../types/Map'
import type { Position } from '../../../types/Position'
import { createGhost, GhostBotStrategy } from '../strategies/GhostBot'
import {
  AdaptiveGhostBotStrategy,
  createAdaptiveGhost,
  decideAdaptiveGhostAction,
} from '../strategies/AdaptiveGhostBot'

/** Carte rectangulaire : murs sur le pourtour + murs intérieurs optionnels. */
function carte(
  width: number,
  height: number,
  murs: readonly Position[] = [],
  destructibles: readonly Position[] = [],
): GameMap {
  const tiles: Tile[][] = Array.from({ length: height }, (_, y) =>
    Array.from({ length: width }, (_, x) =>
      x === 0 || x === width - 1 || y === 0 || y === height - 1
        ? TileType.WALL
        : TileType.FLOOR,
    ),
  )
  for (const { x, y } of murs) tiles[y][x] = TileType.WALL
  for (const { x, y } of destructibles) tiles[y][x] = TileType.WALL_DESTRUCTIBLE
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

it('ne décide rien pour un fantôme mort ou introuvable', () => {
  const mort = { ...createGhost('mort', { x: 2, y: 2 }), alive: false }
  const state = etat(carte(5, 5), { x: 4, y: 4 }, [mort])
  expect(AdaptiveGhostBotStrategy.decide(state, 'mort').direction).toBe('none')
  expect(AdaptiveGhostBotStrategy.decide(state, 'inconnu').direction).toBe('none')
})

it('patrouille aléatoirement sans joueur vivant (aléa injecté)', () => {
  const ghost = createAdaptiveGhost('g', { x: 2, y: 2 })
  const state = etat(carte(5, 5), null, [ghost])
  expect(decideAdaptiveGhostAction(ghost.brain, state, 'g', () => 0).direction).toBe('up')
  expect(decideAdaptiveGhostAction(ghost.brain, state, 'g', () => 0.99).direction).toBe('left')
})

it('G3 : sans joueur vivant, le compteur de blocage repart à zéro', () => {
  const ghost = createAdaptiveGhost('g', { x: 2, y: 2 })
  ghost.brain.blockedTicks = 4
  decideAdaptiveGhostAction(ghost.brain, etat(carte(5, 5), null, [ghost]), 'g', () => 0)
  expect(ghost.brain.blockedTicks).toBe(0)
})

describe('G1 — interception', () => {
  it('vise la position prédite d’un joueur qui fuit en ligne droite', () => {
    const map = carte(11, 5)
    const ghost = createAdaptiveGhost('g', { x: 7, y: 1 })

    // Le joueur file à 2 cases/tick vers la droite : au 3ᵉ tick,
    // l'observation le déclare prévisible (vitesse 2) et le lead est
    // round(2 × 2) = 4 cases — la visée est portée devant lui, à
    // l'endroit où il sera, pas à l'endroit où il est.
    const decisions: BotDirection[] = []
    for (const pos of [
      { x: 3, y: 3 },
      { x: 5, y: 3 },
      { x: 7, y: 3 },
    ]) {
      decisions.push(AdaptiveGhostBotStrategy.decide(etat(map, pos, [ghost]), 'g').direction)
    }

    expect(decisions).toEqual(['down', 'down', 'right'])
  })

  it('la base vise la position actuelle, l’adaptatif vise l’interception', () => {
    const map = carte(11, 5)
    const base = createGhost('gb', { x: 7, y: 1 })
    const adaptif = createAdaptiveGhost('ga', { x: 7, y: 1 })

    // Même trajectoire de fuite que ci-dessus : au 3ᵉ tick, la visée
    // prédictive est (11, 3) au lieu de (7, 3).
    let decisionAdaptif: BotDirection = 'none'
    for (const pos of [
      { x: 3, y: 3 },
      { x: 5, y: 3 },
      { x: 7, y: 3 },
    ]) {
      decisionAdaptif = AdaptiveGhostBotStrategy.decide(etat(map, pos, [adaptif]), 'ga').direction
    }

    expect(GhostBotStrategy.decide(etat(map, { x: 7, y: 3 }, [base]), 'gb').direction).toBe('down')
    expect(decisionAdaptif).toBe('right')
  })
})

describe('G2 — repli BFS après stagnation', () => {
  it('le glouton stagne, puis le BFS contourne par le bas', () => {
    // Le joueur est derrière deux murs : le pas glouton choisit
    // « up » (cul-de-sac) sans jamais se rapprocher. Après 5 ticks de
    // stagnation, le BFS partagé prend le relais et oriente le
    // fantôme par le bas, où la voie est libre.
    const map = carte(7, 7, [
      { x: 3, y: 1 },
      { x: 3, y: 2 },
      { x: 4, y: 1 },
    ])
    const ghost = createAdaptiveGhost('g', { x: 2, y: 2 })

    const decisions: BotDirection[] = []
    for (let t = 0; t < 6; t += 1) {
      decisions.push(
        AdaptiveGhostBotStrategy.decide(etat(map, { x: 4, y: 2 }, [ghost]), 'g').direction,
      )
    }

    expect(decisions).toEqual(['up', 'up', 'up', 'up', 'down', 'up'])
  })
})

describe('non-régression : sans historique d’observation, l’adaptatif est la base', () => {
  // Un mur plein et un mur destructible pour couvrir la capacité du
  // Ghost (can_pass_through_destructible_wall) dans les deux versions.
  const map = carte(9, 7, [{ x: 4, y: 3 }], [{ x: 4, y: 4 }])
  const paires: readonly (readonly [Position, Position])[] = [
    [{ x: 2, y: 2 }, { x: 6, y: 2 }],
    [{ x: 2, y: 4 }, { x: 6, y: 4 }],
    [{ x: 5, y: 2 }, { x: 2, y: 5 }],
    [{ x: 6, y: 5 }, { x: 1, y: 1 }],
  ]

  it.each(paires)('fantôme %j, joueur %j : mêmes décisions que GhostBotStrategy', (fantome, joueur) => {
    const adaptif = createAdaptiveGhost('ga', { ...fantome })
    const base = createGhost('gb', { ...fantome })
    const state = etat(map, joueur, [adaptif, base])

    // Joueur immobile : l'observation (vitesse 0, camp) ne décale jamais
    // la visée — l'adaptatif doit donc décider comme la base à chaque
    // tick, brain qui s'alimente.
    for (let t = 0; t < 8; t += 1) {
      expect(AdaptiveGhostBotStrategy.decide(state, 'ga').direction).toBe(
        GhostBotStrategy.decide(state, 'gb').direction,
      )
    }
  })
})
