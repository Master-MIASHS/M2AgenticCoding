/**
 * Tests des 6 ennemis adaptatifs — équipe Bots/IA
 *
 * Couvre le module partagé d'observation
 * (src/bots/strategies/adaptive/observation.ts) et les stratégies :
 *
 *   - AdaptiveGhostBot    : G1 interception / G2 repli BFS / G3 patrouille
 *   - AdaptiveTrackerBot  : T1 boost dynamique / T2 visée prédictive / T3 jamais d'attente
 *   - AdaptiveSprinterBot : P1 alignement actif / P2 feinte / P3 mur mémorisé
 *   - AdaptiveBomberBot   : B1 bombe anticipée / B2 joueur campé / B3 rampe d'agression
 *   - AdaptiveSlimeBot    : A1 proximité / A2 prédiction / A3 environnement
 *   - AdaptiveGardienBot  : S1 discipline du bouclier / S2 joueur fonceur / S3 recul
 *
 * Le Sprinter et le Bomber sont des pures orchestrations à dépendances :
 * leurs deps sont ici des stubs qui enregistrent les appels (même approche
 * que sprinterBot.test.ts / bomberBot.test.ts). Tout est déterministe :
 * aléa injecté (fixedRandom) et historiques d'observation semés à la main.
 */

import { describe, expect, it } from 'vitest'

import type { BotGameState } from '../../../types/BotStrategy'
import type { Direction } from '../../../types/Direction'
import { TileType, type GameMap } from '../../../types/Map'
import type { Position } from '../../../types/Position'

import { manhattan } from '../shared'

import {
  HISTORY_WINDOW,
  createAdaptiveMemory,
  observePlayer,
  predictLead,
  predictPosition,
} from '../strategies/adaptive/observation'

import {
  ADAPTIVE_GHOST_DEFINITION,
  AdaptiveGhostBotStrategy,
  createAdaptiveGhost,
  createAdaptiveGhostBrain,
  decideAdaptiveGhostAction,
  type AdaptiveGhostMonster,
} from '../strategies/AdaptiveGhostBot'

import {
  AdaptiveTrackerBotStrategy,
  createAdaptiveTracker,
  createAdaptiveTrackerBrain,
  decideAdaptiveTrackerAction,
  type AdaptiveTrackerMonster,
} from '../strategies/AdaptiveTrackerBot'

import {
  createAdaptiveSprinterBrain,
  updateAdaptiveSprinter,
  type AdaptiveSprinter,
  type AdaptiveSprinterDeps,
} from '../strategies/AdaptiveSprinterBot'
import type { Sprinter, SprinterMode } from '../strategies/sprinterBot'

import {
  createAdaptiveBomberBrain,
  updateAdaptiveBomber,
  type AdaptiveBomber,
} from '../strategies/AdaptiveBomberBot'
import type { BomberDeps, BomberMode } from '../strategies/bomberBot'

import {
  createAdaptiveSlimeBrain,
  decideAdaptiveSlimeAction,
  type AdaptiveSlimeState,
} from '../strategies/AdaptiveSlimeBot'

import {
  createAdaptiveGuardianBrain,
  decideAdaptiveGuardianAction,
  type AdaptiveGuardianState,
} from '../strategies/AdaptiveGardienBot'
import { createGuardian } from '../strategies/gardienBot'

import { spawnBot } from '../registry'

/* ============================================================
 * Aides de test
 * ============================================================ */

/** Aléa déterministe : renvoie toujours `value`. */
const fixedRandom = (value: number) => () => value

const DIR_VEC: Record<Direction, { dx: number; dy: number }> = {
  up: { dx: 0, dy: -1 },
  right: { dx: 1, dy: 0 },
  down: { dx: 0, dy: 1 },
  left: { dx: -1, dy: 0 },
}

/** Déplace `pos` d'une case dans `dir` ('none' = ne bouge pas). */
function applyDir(pos: Position, dir: Direction | 'none'): void {
  if (dir === 'none') return
  pos.x += DIR_VEC[dir].dx
  pos.y += DIR_VEC[dir].dy
}

/**
 * Carte `width` × `height` : bordure en murs, intérieur au sol,
 * plus les murs et blocs destructibles listés.
 */
function buildMap(
  width: number,
  height: number,
  walls: Position[] = [],
  destructibles: Position[] = [],
): GameMap {
  const tiles: TileType[][] = Array.from({ length: height }, (_, y) =>
    Array.from({ length: width }, (_, x) => {
      const border = x === 0 || y === 0 || x === width - 1 || y === height - 1
      return border ? TileType.WALL : TileType.FLOOR
    }),
  )
  for (const { x, y } of walls) tiles[y][x] = TileType.WALL
  for (const { x, y } of destructibles) tiles[y][x] = TileType.WALL_DESTRUCTIBLE
  return { width, height, tiles, spawnPoints: [] }
}

/** État du jeu avec un seul Ghost adaptatif et (éventuellement) un joueur. */
function ghostState(map: GameMap, pos: Position, playerPos: Position | null): BotGameState {
  return {
    map,
    players: playerPos ? [{ id: 'p1', position: { ...playerPos }, alive: true }] : [],
    monsters: [createAdaptiveGhost('g1', pos)],
    tick: 0,
  }
}

/** État du jeu avec un seul Tracker adaptatif et (éventuellement) un joueur. */
function trackerState(map: GameMap, pos: Position, playerPos: Position | null): BotGameState {
  return {
    map,
    players: playerPos ? [{ id: 'p1', position: { ...playerPos }, alive: true }] : [],
    monsters: [createAdaptiveTracker('t1', pos)],
    tick: 0,
  }
}

/**
 * Sème l'historique d'observation comme si le joueur avait parcouru
 * `positions` aux ticks précédents. `observePlayer` pousse la position
 * courante à chaque appel : la dernière position semée ici est donc
 * celle du tick PRÉCÉDENT, pas celle du tick courant (que le bot
 * observera lui-même).
 */
function seedSamples(
  memory: { samples: Position[] },
  positions: Position[],
  selfPos: Position,
): void {
  for (const pos of positions) observePlayer(memory, pos, selfPos)
}

/** État factice : les stubs de deps ne consultent jamais l'état du jeu. */
const emptyState = {} as BotGameState

const cellKey = (p: Position) => `${p.x},${p.y}`

/* ============================================================
 * Stubs de dépendances (Sprinter / Bomber)
 * ============================================================ */

interface SprinterStubOptions {
  /** Joueur vu par le Sprinter (null / absent = aucun joueur vivant). */
  player?: Position | null
  /** Cases infranchissables (murs, blocs encore présents, bords). */
  blocked?: Set<string>
  /** Cases contenant un bloc destructible. */
  destructible?: Set<string>
  /** Récupération de la sonnerie terminée ? */
  stunOver?: boolean
}

interface SprinterCalls {
  moveTowards: Position[]
  patrol: number
  chargeStraightLine: number
  stopOnWallCollision: number
  destroyed: Position[]
}

/**
 * Stubs de AdaptiveSprinterDeps : la géométrie de base (alignement,
 * ligne de vue, case suivante) est réellement implémentée, les appels
 * de « comportement » sont enregistrés pour les assertions.
 */
function makeSprinterDeps(options: SprinterStubOptions = {}): {
  deps: AdaptiveSprinterDeps
  calls: SprinterCalls
} {
  const calls: SprinterCalls = {
    moveTowards: [],
    patrol: 0,
    chargeStraightLine: 0,
    stopOnWallCollision: 0,
    destroyed: [],
  }

  const nextCell = (from: Position, dir: Direction): Position => ({
    x: from.x + DIR_VEC[dir].dx,
    y: from.y + DIR_VEC[dir].dy,
  })

  const deps: AdaptiveSprinterDeps = {
    findNearestPlayer: () =>
      options.player ? { id: 'p1', position: { ...options.player }, alive: true } : null,
    isAligned: (a, b) => a.x === b.x || a.y === b.y,
    hasLineOfSight: () => true,
    directionTowards: (from, to) => {
      if (to.x > from.x) return 'right'
      if (to.x < from.x) return 'left'
      if (to.y > from.y) return 'down'
      return 'up'
    },
    nextCell,
    isDestructibleBlock: (_state, cell) => options.destructible?.has(cellKey(cell)) ?? false,
    destroyBlock: (_state, cell) => {
      calls.destroyed.push({ ...cell })
    },
    isBlocked: (_state, cell) => options.blocked?.has(cellKey(cell)) ?? false,
    chargeStraightLine: (sprinter: Sprinter) => {
      calls.chargeStraightLine += 1
      const next = nextCell(sprinter.position, sprinter.direction)
      sprinter.position = { x: next.x, y: next.y }
    },
    stopOnWallCollision: () => {
      calls.stopOnWallCollision += 1
    },
    updateStun: () => options.stunOver ?? false,
    patrol: () => {
      calls.patrol += 1
    },
    moveTowards: (_sprinter, _state, target) => {
      calls.moveTowards.push({ ...target })
    },
  }

  return { deps, calls }
}

interface BomberStubOptions {
  player?: Position | null
  /** La visée (position de la bombe) serait-elle touchée ? */
  inBlastRange?: (target: Position) => boolean
  canPlaceNow?: boolean
  nearOwnBombs?: boolean
}

interface BomberCalls {
  placed: { ownerId: string; position: Position; range: number }[]
  avoid: number
  moveTowards: Position[]
  patrol: number
}

/** Stubs de BomberDeps : mêmes règles que pour le Sprinter. */
function makeBomberDeps(options: BomberStubOptions = {}): {
  deps: BomberDeps
  calls: BomberCalls
} {
  const calls: BomberCalls = {
    placed: [],
    avoid: 0,
    moveTowards: [],
    patrol: 0,
  }

  const deps: BomberDeps = {
    findNearestPlayer: () =>
      options.player ? { id: 'p1', position: { ...options.player }, alive: true } : null,
    isInBlastRange: (_state, _from, target) => options.inBlastRange?.(target) ?? false,
    canPlaceBombNow: () => options.canPlaceNow ?? true,
    placeBomb: (_state, ownerId, position, range) => {
      calls.placed.push({ ownerId, position: { ...position }, range })
    },
    isNearOwnBombs: () => options.nearOwnBombs ?? false,
    avoidOwnBombs: () => {
      calls.avoid += 1
    },
    moveTowards: (_bomber, _state, target) => {
      calls.moveTowards.push({ ...target })
    },
    patrol: () => {
      calls.patrol += 1
    },
  }

  return { deps, calls }
}

/* ============================================================
 * Fabriques d'entités
 * ============================================================ */

function makeSprinter(pos: Position, mode: SprinterMode = 'patrol'): AdaptiveSprinter {
  return {
    id: 's1',
    position: { ...pos },
    direction: 'right',
    speed: 2.0,
    hp: 1,
    alive: true,
    canDestroyBlocks: true,
    mode,
    brain: createAdaptiveSprinterBrain(),
  }
}

function makeBomber(pos: Position, mode: BomberMode = 'hunting'): AdaptiveBomber {
  return {
    id: 'b1',
    position: { ...pos },
    direction: 'right',
    speed: 1.0,
    hp: 1,
    alive: true,
    range: 2,
    canPlaceBomb: true,
    isImmuneToOwnExplosion: true,
    mode,
    brain: createAdaptiveBomberBrain(),
  }
}

function makeSlime(
  pos: Position,
  dir: { dx: number; dy: number } | null,
): AdaptiveSlimeState {
  return {
    position: { ...pos },
    direction: dir ? { ...dir } : undefined,
    is_dead: false,
    brain: createAdaptiveSlimeBrain(),
  }
}

/**
 * Gardien à `pos`, orienté `dir`, bouclier à `shield` PV.
 * `createGuardian` tire sa direction au hasard : on l'écrase toujours.
 */
function makeGuardian(
  pos: Position,
  dir: { dx: number; dy: number },
  shield: number,
): AdaptiveGuardianState {
  return {
    ...createGuardian(pos.x, pos.y),
    position: { ...pos },
    direction: { ...dir },
    shieldHealth: shield,
    brain: createAdaptiveGuardianBrain(),
  }
}

/* ============================================================
 * 1. MODULE PARTAGÉ — observePlayer
 * ============================================================ */

describe('observation — observePlayer', () => {
  const self = { x: 0, y: 0 }

  it('renvoie une observation vide sans joueur et ne retient rien', () => {
    const memory = createAdaptiveMemory()

    const obs = observePlayer(memory, null, self)

    expect(obs).toEqual({
      speed: 0,
      fleeing: false,
      closing: false,
      camping: false,
      predictable: false,
      dominantDirection: null,
      directionChanges: 0,
      movedInWindow: 0,
    })
    expect(memory.samples).toEqual([])
  })

  it('une seule position : pas encore de vitesse à estimer', () => {
    const memory = createAdaptiveMemory()

    const obs = observePlayer(memory, { x: 2, y: 0 }, self)

    expect(memory.samples).toEqual([{ x: 2, y: 0 }])
    expect(obs.speed).toBe(0)
    expect(obs.predictable).toBe(false)
  })

  it('mesure la vitesse sur la fenêtre et reconnaît une fuite en ligne droite', () => {
    const memory = createAdaptiveMemory()
    observePlayer(memory, { x: 2, y: 0 }, self)
    observePlayer(memory, { x: 3, y: 0 }, self)
    const obs = observePlayer(memory, { x: 4, y: 0 }, self)

    expect(obs.speed).toBe(1)
    expect(obs.movedInWindow).toBe(2)
    expect(obs.directionChanges).toBe(0)
    expect(obs.dominantDirection).toBe('right')
    expect(obs.predictable).toBe(true)
  })

  it('plafonne la fenêtre à HISTORY_WINDOW positions', () => {
    const memory = createAdaptiveMemory()
    for (let i = 0; i < 20; i += 1) observePlayer(memory, { x: i, y: 0 }, self)

    expect(memory.samples).toHaveLength(HISTORY_WINDOW)
  })

  it("détecte un joueur qui s'éloigne (fleeing)", () => {
    const memory = createAdaptiveMemory()
    observePlayer(memory, { x: 2, y: 0 }, self)
    observePlayer(memory, { x: 3, y: 0 }, self)
    const obs = observePlayer(memory, { x: 4, y: 0 }, self)

    expect(obs.fleeing).toBe(true)
    expect(obs.closing).toBe(false)
  })

  it("détecte un joueur qui s'approche (closing)", () => {
    const memory = createAdaptiveMemory()
    observePlayer(memory, { x: 4, y: 0 }, self)
    observePlayer(memory, { x: 3, y: 0 }, self)
    const obs = observePlayer(memory, { x: 2, y: 0 }, self)

    expect(obs.closing).toBe(true)
    expect(obs.fleeing).toBe(false)
  })

  it('détecte un joueur campé (4 positions, à peine de déplacement)', () => {
    const memory = createAdaptiveMemory()
    observePlayer(memory, { x: 3, y: 0 }, self)
    observePlayer(memory, { x: 3, y: 0 }, self)
    observePlayer(memory, { x: 3, y: 0 }, self)
    const obs = observePlayer(memory, { x: 3, y: 0 }, self)

    expect(obs.camping).toBe(true)
    expect(obs.speed).toBe(0)
    expect(obs.dominantDirection).toBeNull()
    expect(obs.predictable).toBe(false)
  })

  it('compte les changements de direction (le joueur n’est plus prévisible)', () => {
    const memory = createAdaptiveMemory()
    observePlayer(memory, { x: 2, y: 0 }, self)
    observePlayer(memory, { x: 3, y: 0 }, self)
    observePlayer(memory, { x: 3, y: 1 }, self)
    const obs = observePlayer(memory, { x: 4, y: 1 }, self)

    expect(obs.directionChanges).toBe(2)
    expect(obs.predictable).toBe(false)
    expect(obs.dominantDirection).toBe('right')
  })

  it('conserve la dernière direction après une pause (mais n’est plus prévisible)', () => {
    const memory = createAdaptiveMemory()
    observePlayer(memory, { x: 2, y: 0 }, self)
    observePlayer(memory, { x: 3, y: 0 }, self)
    const obs = observePlayer(memory, { x: 3, y: 0 }, self)

    expect(obs.dominantDirection).toBe('right')
    expect(obs.predictable).toBe(false)
    expect(obs.movedInWindow).toBe(1)
  })

  it('vide la fenêtre sur une téléportation (saut de plus de 8 cases)', () => {
    const memory = createAdaptiveMemory()
    observePlayer(memory, { x: 4, y: 0 }, self)
    const obs = observePlayer(memory, { x: 50, y: 50 }, self)

    expect(memory.samples).toEqual([{ x: 50, y: 50 }])
    expect(obs.speed).toBe(0)
  })

  it("ne traite PAS un saut d'exactement 8 cases comme une téléportation", () => {
    const memory = createAdaptiveMemory()
    observePlayer(memory, { x: 0, y: 0 }, self)
    observePlayer(memory, { x: 1, y: 0 }, self)
    observePlayer(memory, { x: 2, y: 0 }, self)
    const obs = observePlayer(memory, { x: 10, y: 0 }, self)

    expect(memory.samples).toHaveLength(4)
    expect(obs.speed).toBeCloseTo(10 / 3)
    expect(obs.predictable).toBe(true)
    expect(obs.dominantDirection).toBe('right')
  })
})

/* ============================================================
 * 2. MODULE PARTAGÉ — prédiction
 * ============================================================ */

describe('observation — prédiction', () => {
  const self = { x: 0, y: 0 }

  /** Observation réelle en fin de séquence (comme un bot la verrait). */
  function observationOf(positions: Position[]) {
    const memory = createAdaptiveMemory()
    const results = positions.map((pos) => observePlayer(memory, pos, self))
    return results[results.length - 1]
  }

  it('ne déplace rien sans direction ni lead', () => {
    expect(predictPosition({ x: 2, y: 3 }, null, 3)).toEqual({ x: 2, y: 3 })
    expect(predictPosition({ x: 2, y: 3 }, 'right', 0)).toEqual({ x: 2, y: 3 })
  })

  it('avance de `lead` cases le long de la direction', () => {
    expect(predictPosition({ x: 2, y: 3 }, 'right', 3)).toEqual({ x: 5, y: 3 })
    expect(predictPosition({ x: 2, y: 3 }, 'up', 2)).toEqual({ x: 2, y: 1 })
  })

  it('lead nul si le joueur n’est pas prévisible', () => {
    const obs = observationOf([{ x: 2, y: 0 }])

    expect(predictLead(obs)).toBe(0)
  })

  it('lead proportionnel à la vitesse mesurée (horizon 1 tick)', () => {
    const obs = observationOf([
      { x: 2, y: 0 },
      { x: 3, y: 0 },
      { x: 4, y: 0 },
    ])

    expect(obs.predictable).toBe(true)
    expect(predictLead(obs, 1)).toBe(1)
  })

  it('lead doublé sur un horizon de 2 ticks', () => {
    const obs = observationOf([
      { x: 2, y: 0 },
      { x: 4, y: 0 },
      { x: 6, y: 0 },
    ])

    expect(obs.speed).toBe(2)
    expect(predictLead(obs, 2)).toBe(4)
  })

  it('plafonne le lead à maxLead', () => {
    const veryFast = observationOf([
      { x: 2, y: 0 },
      { x: 6, y: 0 },
      { x: 10, y: 0 },
    ])
    expect(veryFast.speed).toBe(4)
    expect(predictLead(veryFast, 2)).toBe(6)

    const obs = observationOf([
      { x: 2, y: 0 },
      { x: 5, y: 0 },
      { x: 8, y: 0 },
    ])
    expect(obs.speed).toBe(3)
    expect(predictLead(obs, 2, 3)).toBe(3)
  })

  it('un joueur à 0,75 cases/tick reste prévisible (lead minimal de 1)', () => {
    const obs = observationOf([
      { x: 1, y: 0 },
      { x: 1, y: 0 },
      { x: 2, y: 0 },
      { x: 3, y: 0 },
      { x: 4, y: 0 },
    ])

    expect(obs.speed).toBeCloseTo(0.75)
    expect(obs.predictable).toBe(true)
    expect(predictLead(obs, 1)).toBe(1)
  })
})

/* ============================================================
 * 3. GHOST ADAPTATIF
 * ============================================================ */

describe('Ghost adaptatif — garde-fous', () => {
  it("reste immobile s'il est mort", () => {
    const state = ghostState(buildMap(9, 9), { x: 5, y: 5 }, { x: 2, y: 2 })
    state.monsters[0].alive = false
    const brain = createAdaptiveGhostBrain()

    const action = decideAdaptiveGhostAction(brain, state, 'g1')

    expect(action.direction).toBe('none')
  })

  it('reste immobile sans case franchissable', () => {
    const state = ghostState(buildMap(3, 3), { x: 1, y: 1 }, { x: 2, y: 2 })
    const brain = createAdaptiveGhostBrain()

    const action = decideAdaptiveGhostAction(brain, state, 'g1')

    expect(action.direction).toBe('none')
  })
})

describe('Ghost adaptatif — G3, patrouille sans joueur', () => {
  it('patrouille aléatoirement (aléa injecté) et remet le compteur de blocage à zéro', () => {
    const state = ghostState(buildMap(5, 5), { x: 2, y: 2 }, null)
    const brain = createAdaptiveGhostBrain()
    brain.blockedTicks = 4

    const action = decideAdaptiveGhostAction(brain, state, 'g1', fixedRandom(0))

    // Ordre de DIRECTION_OFFSETS : up, right, down, left — l'index 0 gagne.
    expect(action.direction).toBe('up')
    expect(brain.blockedTicks).toBe(0)
  })
})

describe('Ghost adaptatif — G1, interception prédictive', () => {
  it('vise la position actuelle sans historique d’observation', () => {
    const state = ghostState(buildMap(9, 9), { x: 5, y: 2 }, { x: 5, y: 5 })
    const brain = createAdaptiveGhostBrain()

    const action = decideAdaptiveGhostAction(brain, state, 'g1')

    expect(action.direction).toBe('down')
  })

  it('vise la position PRÉDITE quand le joueur fuit en ligne droite', () => {
    const state = ghostState(buildMap(9, 9), { x: 5, y: 2 }, { x: 5, y: 5 })
    const brain = createAdaptiveGhostBrain()
    seedSamples(brain.player, [{ x: 2, y: 5 }, { x: 3, y: 5 }, { x: 4, y: 5 }], { x: 5, y: 2 })

    const action = decideAdaptiveGhostAction(brain, state, 'g1')

    // Joueur à 1 case/tick vers la droite : visée (7,5) au lieu de (5,5)
    // → le meilleur pas est à droite, pas en bas.
    expect(action.direction).toBe('right')
  })
})

describe('Ghost adaptatif — G2, repli BFS après stagnation', () => {
  const walls = [
    { x: 2, y: 2 },
    { x: 3, y: 2 },
    { x: 4, y: 2 },
    { x: 2, y: 3 },
  ]
  const ghostPos = { x: 1, y: 3 }
  const playerPos = { x: 5, y: 3 }

  it('garde le glouton tant que le blocage n’atteint pas 5 ticks', () => {
    const state = ghostState(buildMap(9, 9, walls), ghostPos, playerPos)
    const brain = createAdaptiveGhostBrain()

    const action = decideAdaptiveGhostAction(brain, state, 'g1')

    expect(action.direction).toBe('up')
    expect(brain.blockedTicks).toBe(1)
  })

  it('contourne le mur par BFS au 5e tick de stagnation', () => {
    const state = ghostState(buildMap(9, 9, walls), ghostPos, playerPos)
    const brain = createAdaptiveGhostBrain()
    brain.blockedTicks = 4

    const action = decideAdaptiveGhostAction(brain, state, 'g1')

    expect(action.direction).toBe('down')
    expect(brain.blockedTicks).toBe(0)
  })

  it('rapproche réellement le fantôme du joueur sur plusieurs ticks', () => {
    const state = ghostState(buildMap(11, 11), { x: 5, y: 1 }, { x: 2, y: 5 })
    const ghost = state.monsters[0] as AdaptiveGhostMonster
    const initialDistance = manhattan(ghost.position, state.players[0].position)

    for (let tick = 0; tick < 6; tick += 1) {
      // Le joueur fuit à 1 case/tick vers la droite pendant la partie.
      const action = AdaptiveGhostBotStrategy.decide(state, 'g1')
      applyDir(ghost.position, action.direction)
      state.players[0].position.x += 1
    }

    expect(initialDistance).toBe(7)
    expect(ghost.position).toEqual({ x: 9, y: 3 })
    expect(manhattan(ghost.position, state.players[0].position)).toBe(3)
  })
})

/* ============================================================
 * 4. TRACKER ADAPTATIF
 * ============================================================ */

describe('Tracker adaptatif — garde-fous', () => {
  it("reste immobile s'il est mort (vitesse normale)", () => {
    const state = trackerState(buildMap(9, 9), { x: 5, y: 5 }, { x: 2, y: 2 })
    state.monsters[0].alive = false
    const brain = createAdaptiveTrackerBrain()

    const action = decideAdaptiveTrackerAction(brain, state, 't1')

    expect(action.direction).toBe('none')
    expect(action.speed).toBe(1)
  })

  it('reste immobile sans case franchissable', () => {
    const state = trackerState(buildMap(3, 3), { x: 1, y: 1 }, { x: 2, y: 2 })
    const brain = createAdaptiveTrackerBrain()

    const action = decideAdaptiveTrackerAction(brain, state, 't1')

    expect(action.direction).toBe('none')
  })

  it('patrouille aléatoirement sans joueur (aléa injecté)', () => {
    const state = trackerState(buildMap(9, 9), { x: 5, y: 5 }, null)
    const brain = createAdaptiveTrackerBrain()

    const action = decideAdaptiveTrackerAction(brain, state, 't1', fixedRandom(0))

    // Ordre des DIRS du traqueur : up, down, left, right — l'index 0 gagne.
    expect(action.direction).toBe('up')
    expect(action.speed).toBe(1)
  })
})

describe('Tracker adaptatif — T1, boost dynamique', () => {
  const pos = { x: 5, y: 5 }

  it('booste fort et tôt face à un joueur rapide proche (1.75)', () => {
    const state = trackerState(buildMap(15, 15), pos, { x: 9, y: 5 })
    const brain = createAdaptiveTrackerBrain()
    seedSamples(brain.player, [{ x: 5, y: 5 }, { x: 7, y: 5 }], pos)

    const action = decideAdaptiveTrackerAction(brain, state, 't1')

    expect(action.speed).toBe(1.75)
  })

  it('ne booste pas un joueur rapide encore loin (1.0)', () => {
    const state = trackerState(buildMap(15, 15), pos, { x: 12, y: 5 })
    const brain = createAdaptiveTrackerBrain()
    seedSamples(brain.player, [{ x: 5, y: 5 }, { x: 8, y: 5 }, { x: 11, y: 5 }], pos)

    const action = decideAdaptiveTrackerAction(brain, state, 't1')

    expect(action.speed).toBe(1.0)
  })

  it('booste seulement de près face à un joueur campé (1.5 sous 2 cases)', () => {
    const state = trackerState(buildMap(9, 9), pos, { x: 6, y: 5 })
    const brain = createAdaptiveTrackerBrain()
    seedSamples(
      brain.player,
      [{ x: 6, y: 5 }, { x: 6, y: 5 }, { x: 6, y: 5 }],
      pos,
    )

    const action = decideAdaptiveTrackerAction(brain, state, 't1')

    expect(action.speed).toBe(1.5)
  })

  it('ne booste pas un joueur campé encore loin (1.0)', () => {
    const state = trackerState(buildMap(9, 9), pos, { x: 8, y: 5 })
    const brain = createAdaptiveTrackerBrain()
    seedSamples(brain.player, [{ x: 8, y: 5 }, { x: 8, y: 5 }, { x: 8, y: 5 }], pos)

    const action = decideAdaptiveTrackerAction(brain, state, 't1')

    expect(action.speed).toBe(1.0)
  })

  it('conserve le comportement de base pour un profil intermédiaire proche (1.5 sous 4)', () => {
    const state = trackerState(buildMap(15, 15), pos, { x: 9, y: 5 })
    const brain = createAdaptiveTrackerBrain()
    seedSamples(brain.player, [{ x: 7, y: 5 }, { x: 8, y: 5 }, { x: 8, y: 5 }], pos)

    const action = decideAdaptiveTrackerAction(brain, state, 't1')

    expect(action.speed).toBe(1.5)
  })

  it('conserve le comportement de base pour un profil lent lointain (1.0)', () => {
    const state = trackerState(buildMap(15, 15), pos, { x: 10, y: 5 })
    const brain = createAdaptiveTrackerBrain()
    seedSamples(brain.player, [{ x: 9, y: 5 }, { x: 9, y: 5 }, { x: 10, y: 5 }], pos)

    const action = decideAdaptiveTrackerAction(brain, state, 't1')

    expect(action.speed).toBe(1.0)
  })
})

describe('Tracker adaptatif — T2, visée prédictive', () => {
  const wall = [{ x: 4, y: 5 }]
  const trackerPos = { x: 1, y: 5 }
  const playerPos = { x: 5, y: 5 }

  it('vise la position actuelle sans historique (contourne par le haut)', () => {
    const state = trackerState(buildMap(9, 9, wall), trackerPos, playerPos)
    const brain = createAdaptiveTrackerBrain()

    const action = decideAdaptiveTrackerAction(brain, state, 't1')

    expect(action.direction).toBe('up')
  })

  it('vise la position PRÉDITE du fuyard (contourne par le bas)', () => {
    const state = trackerState(buildMap(9, 9, wall), trackerPos, playerPos)
    const brain = createAdaptiveTrackerBrain()
    seedSamples(brain.player, [{ x: 5, y: 3 }, { x: 5, y: 4 }], trackerPos)

    const action = decideAdaptiveTrackerAction(brain, state, 't1')

    expect(action.direction).toBe('down')
  })
})

describe('Tracker adaptatif — T3, jamais d’attente', () => {
  it('prend le meilleur pas glouton quand le BFS est bloqué par un mur destructible', () => {
    const state = trackerState(buildMap(7, 3, [], [{ x: 3, y: 1 }]), { x: 1, y: 1 }, { x: 5, y: 1 })
    const brain = createAdaptiveTrackerBrain()

    const action = decideAdaptiveTrackerAction(brain, state, 't1')

    expect(action.direction).toBe('right')
  })
})

describe('Tracker adaptatif — plusieurs ticks', () => {
  it('rapproche le traqueur d’un joueur statique', () => {
    const state = trackerState(buildMap(11, 11), { x: 1, y: 1 }, { x: 9, y: 9 })
    const initialDistance = manhattan(state.monsters[0].position, state.players[0].position)

    for (let tick = 0; tick < 10; tick += 1) {
      const action = AdaptiveTrackerBotStrategy.decide(state, 't1')
      applyDir(state.monsters[0].position, action.direction)
    }

    expect(initialDistance).toBe(16)
    expect(manhattan(state.monsters[0].position, state.players[0].position)).toBeLessThan(
      initialDistance,
    )
  })
})

/* ============================================================
 * 5. SPRINTER ADAPTATIF
 * ============================================================ */

describe('Sprinter adaptatif — garde-fous', () => {
  it('ne fait rien s’il est mort', () => {
    const sprinter = { ...makeSprinter({ x: 2, y: 2 }), alive: false }
    const { deps, calls } = makeSprinterDeps({ player: { x: 5, y: 2 } })

    updateAdaptiveSprinter(sprinter, emptyState, 1, deps)

    expect(calls.patrol).toBe(0)
    expect(calls.moveTowards).toHaveLength(0)
    expect(calls.chargeStraightLine).toBe(0)
  })

  it('patrouille sans joueur vivant (compteur de feinte remis à zéro)', () => {
    const sprinter = makeSprinter({ x: 2, y: 2 })
    sprinter.brain.alignedTicks = 2
    const { deps, calls } = makeSprinterDeps()

    updateAdaptiveSprinter(sprinter, emptyState, 1, deps)

    expect(calls.patrol).toBe(1)
    expect(sprinter.brain.alignedTicks).toBe(0)
    expect(sprinter.mode).toBe('patrol')
  })
})

describe('Sprinter adaptatif — P1, alignement actif', () => {
  it('file sur la RANGÉE du joueur quand c’est l’axe le plus proche', () => {
    const sprinter = makeSprinter({ x: 2, y: 2 })
    const { deps, calls } = makeSprinterDeps({ player: { x: 5, y: 4 } })

    updateAdaptiveSprinter(sprinter, emptyState, 1, deps)

    expect(calls.moveTowards).toEqual([{ x: 2, y: 4 }])
    expect(calls.patrol).toBe(0)
    expect(sprinter.mode).toBe('patrol')
  })

  it('file sur la COLONNE du joueur quand c’est l’axe le plus proche', () => {
    const sprinter = makeSprinter({ x: 2, y: 2 })
    const { deps, calls } = makeSprinterDeps({ player: { x: 4, y: 5 } })

    updateAdaptiveSprinter(sprinter, emptyState, 1, deps)

    expect(calls.moveTowards).toEqual([{ x: 4, y: 2 }])
  })

  it('privilégie la rangée en cas d’égalité', () => {
    const sprinter = makeSprinter({ x: 2, y: 2 })
    const { deps, calls } = makeSprinterDeps({ player: { x: 5, y: 5 } })

    updateAdaptiveSprinter(sprinter, emptyState, 1, deps)

    expect(calls.moveTowards).toEqual([{ x: 2, y: 5 }])
  })
})

describe('Sprinter adaptatif — P2, feinte en début de partie', () => {
  it('attend 3 ticks d’alignement soutenu avant de charger', () => {
    const sprinter = makeSprinter({ x: 2, y: 2 })
    const { deps, calls } = makeSprinterDeps({ player: { x: 5, y: 2 } })

    updateAdaptiveSprinter(sprinter, emptyState, 1, deps)
    expect(calls.patrol).toBe(1)
    expect(sprinter.mode).toBe('patrol')

    updateAdaptiveSprinter(sprinter, emptyState, 1, deps)
    expect(calls.patrol).toBe(2)
    expect(sprinter.mode).toBe('patrol')

    updateAdaptiveSprinter(sprinter, emptyState, 1, deps)
    expect(calls.chargeStraightLine).toBe(1)
    expect(sprinter.mode).toBe('charging')
    expect(sprinter.direction).toBe('right')
  })

  it('charge immédiatement après la phase de feinte (brain.time ≥ 10 s)', () => {
    const sprinter = makeSprinter({ x: 2, y: 2 })
    sprinter.brain.time = 10
    const { deps, calls } = makeSprinterDeps({ player: { x: 5, y: 2 } })

    updateAdaptiveSprinter(sprinter, emptyState, 1, deps)

    expect(sprinter.mode).toBe('charging')
    expect(calls.chargeStraightLine).toBe(1)
  })

  it('remet le compteur à zéro si l’alignement est perdu', () => {
    const sprinter = makeSprinter({ x: 2, y: 2 })
    const { deps, calls } = makeSprinterDeps({ player: { x: 5, y: 2 } })

    updateAdaptiveSprinter(sprinter, emptyState, 1, deps)
    updateAdaptiveSprinter(sprinter, emptyState, 1, deps)
    expect(sprinter.brain.alignedTicks).toBe(2)

    // Le joueur quitte la rangée : plus d’alignement.
    deps.findNearestPlayer = () => ({ id: 'p1', position: { x: 5, y: 4 }, alive: true })
    updateAdaptiveSprinter(sprinter, emptyState, 1, deps)

    expect(sprinter.brain.alignedTicks).toBe(0)
    expect(calls.moveTowards).toEqual([{ x: 2, y: 4 }])
    expect(sprinter.mode).toBe('patrol')
  })
})

describe('Sprinter adaptatif — P3, mur mémorisé', () => {
  it('mémorise la direction du choc et reste sonné', () => {
    const sprinter = makeSprinter({ x: 2, y: 2 }, 'charging')
    const { deps, calls } = makeSprinterDeps({
      blocked: new Set([cellKey({ x: 3, y: 2 })]),
    })

    updateAdaptiveSprinter(sprinter, emptyState, 1, deps)

    expect(sprinter.brain.lastWallDir).toBe('right')
    expect(calls.stopOnWallCollision).toBe(1)
    expect(sprinter.mode).toBe('stunned')
    expect(calls.chargeStraightLine).toBe(0)
  })

  it('ne recharge PAS dans la direction d’un mur encore là', () => {
    const sprinter = makeSprinter({ x: 2, y: 2 })
    sprinter.brain.lastWallDir = 'right'
    sprinter.brain.time = 10
    const { deps, calls } = makeSprinterDeps({
      player: { x: 5, y: 2 },
      blocked: new Set([cellKey({ x: 3, y: 2 })]),
    })

    updateAdaptiveSprinter(sprinter, emptyState, 1, deps)

    expect(sprinter.mode).toBe('patrol')
    expect(calls.moveTowards).toHaveLength(1)
    expect(calls.chargeStraightLine).toBe(0)
  })

  it('recharge une fois la case dégagée', () => {
    const sprinter = makeSprinter({ x: 2, y: 2 })
    sprinter.brain.lastWallDir = 'right'
    sprinter.brain.time = 10
    const { deps, calls } = makeSprinterDeps({ player: { x: 5, y: 2 } })

    updateAdaptiveSprinter(sprinter, emptyState, 1, deps)

    expect(sprinter.mode).toBe('charging')
    expect(calls.chargeStraightLine).toBe(1)
  })

  it('détruit un bloc destructible sur la route de la charge', () => {
    const sprinter = makeSprinter({ x: 2, y: 2 }, 'charging')
    const { deps, calls } = makeSprinterDeps({
      destructible: new Set([cellKey({ x: 3, y: 2 })]),
    })

    updateAdaptiveSprinter(sprinter, emptyState, 1, deps)

    expect(calls.destroyed).toEqual([{ x: 3, y: 2 }])
    expect(calls.chargeStraightLine).toBe(1)
    expect(sprinter.mode).toBe('charging')
  })

  it("reste sonné tant que la récupération n'est pas finie, puis repart en patrouille", () => {
    const sprinter = makeSprinter({ x: 2, y: 2 }, 'stunned')
    const { deps, calls } = makeSprinterDeps({ stunOver: false })

    updateAdaptiveSprinter(sprinter, emptyState, 1, deps)
    expect(sprinter.mode).toBe('stunned')
    expect(calls.patrol).toBe(0)

    deps.updateStun = () => true
    updateAdaptiveSprinter(sprinter, emptyState, 1, deps)
    expect(sprinter.mode).toBe('patrol')
    expect(sprinter.brain.alignedTicks).toBe(0)
  })
})

/* ============================================================
 * 6. BOMBER ADAPTATIF
 * ============================================================ */

describe('Bomber adaptatif — garde-fous', () => {
  it('ne fait rien s’il est mort', () => {
    const bomber = { ...makeBomber({ x: 2, y: 5 }), alive: false }
    const { deps, calls } = makeBomberDeps({ player: { x: 5, y: 5 } })

    updateAdaptiveBomber(bomber, emptyState, 1, deps)

    expect(calls.placed).toHaveLength(0)
    expect(calls.moveTowards).toHaveLength(0)
    expect(calls.patrol).toBe(0)
  })

  it('patrouille sans joueur vivant', () => {
    const bomber = makeBomber({ x: 2, y: 5 })
    const { deps, calls } = makeBomberDeps()

    updateAdaptiveBomber(bomber, emptyState, 1, deps)

    expect(calls.patrol).toBe(1)
    expect(bomber.mode).toBe('hunting')
  })
})

describe('Bomber adaptatif — B1, bombe anticipée', () => {
  it('pose une bombe sur la position PRÉDITE du fuyard, puis s’écarte', () => {
    const bomber = makeBomber({ x: 2, y: 5 })
    seedSamples(bomber.brain.player, [{ x: 3, y: 5 }, { x: 4, y: 5 }], { x: 2, y: 5 })
    const { deps, calls } = makeBomberDeps({
      player: { x: 5, y: 5 },
      inBlastRange: (target) => target.x === 7 && target.y === 5,
    })

    updateAdaptiveBomber(bomber, emptyState, 1, deps)

    expect(calls.placed).toEqual([
      { ownerId: 'b1', position: { x: 2, y: 5 }, range: 2 },
    ])
    expect(bomber.mode).toBe('retreating')
    expect(calls.avoid).toBe(1)
    expect(calls.moveTowards).toHaveLength(0)
  })

  it("n'en pose pas si la visée n'est pas à portée (approche le joueur)", () => {
    const bomber = makeBomber({ x: 2, y: 5 })
    const { deps, calls } = makeBomberDeps({ player: { x: 5, y: 5 } })

    updateAdaptiveBomber(bomber, emptyState, 1, deps)

    expect(calls.placed).toHaveLength(0)
    expect(calls.moveTowards).toEqual([{ x: 5, y: 5 }])
    expect(bomber.mode).toBe('hunting')
  })

  it('n’en pose jamais sans la capacité can_place_bomb', () => {
    const bomber = { ...makeBomber({ x: 2, y: 5 }), canPlaceBomb: false }
    const { deps, calls } = makeBomberDeps({
      player: { x: 5, y: 5 },
      inBlastRange: () => true,
    })

    updateAdaptiveBomber(bomber, emptyState, 1, deps)

    expect(calls.placed).toHaveLength(0)
    expect(calls.moveTowards).toEqual([{ x: 5, y: 5 }])
  })
})

describe('Bomber adaptatif — B2, joueur campé', () => {
  it('stoppe son approche à portée face à un joueur campé (pas de harcèlement)', () => {
    const bomber = makeBomber({ x: 2, y: 5 })
    seedSamples(
      bomber.brain.player,
      [{ x: 5, y: 5 }, { x: 5, y: 5 }, { x: 5, y: 5 }],
      { x: 2, y: 5 },
    )
    const { deps, calls } = makeBomberDeps({
      player: { x: 5, y: 5 },
      inBlastRange: () => true,
      canPlaceNow: false,
    })

    updateAdaptiveBomber(bomber, emptyState, 1, deps)

    expect(calls.placed).toHaveLength(0)
    expect(calls.moveTowards).toHaveLength(0)
    expect(calls.patrol).toBe(0)
    expect(bomber.mode).toBe('hunting')
  })
})

describe('Bomber adaptatif — B3, rampe d’agression', () => {
  it('s’écarte de ses bombes tant que la rampe n’est pas écoulée', () => {
    const bomber = makeBomber({ x: 2, y: 5 }, 'retreating')
    const { deps, calls } = makeBomberDeps({ nearOwnBombs: true })

    updateAdaptiveBomber(bomber, emptyState, 1, deps)

    expect(calls.avoid).toBe(1)
    expect(bomber.mode).toBe('retreating')
  })

  it('reprend la chasse après RAMP_SECONDS, même près de ses bombes', () => {
    const bomber = makeBomber({ x: 2, y: 5 }, 'retreating')
    bomber.brain.time = 59
    const { deps, calls } = makeBomberDeps({ nearOwnBombs: true })

    updateAdaptiveBomber(bomber, emptyState, 1, deps)

    expect(calls.avoid).toBe(0)
    expect(bomber.mode).toBe('hunting')
  })
})

/* ============================================================
 * 7. SLIME ADAPTATIF
 * ============================================================ */

describe('Slime adaptatif — garde-fous', () => {
  it("reste immobile s'il est mort", () => {
    const slime = { ...makeSlime({ x: 4, y: 4 }, { dx: 1, dy: 0 }), is_dead: true }

    const action = decideAdaptiveSlimeAction(slime, { player: null })

    expect(action).toEqual({ type: 'idle' })
  })

  it('déambule sans joueur (garde sa direction)', () => {
    const slime = makeSlime({ x: 4, y: 4 }, { dx: 1, dy: 0 })

    const action = decideAdaptiveSlimeAction(slime, { player: null })

    expect(action).toEqual({ type: 'move', direction: { dx: 1, dy: 0 } })
  })
})

describe('Slime adaptatif — A1, proximité', () => {
  it('ignore un joueur hors de portée (plus de 6 cases, garde sa direction)', () => {
    const slime = makeSlime({ x: 2, y: 2 }, { dx: -1, dy: 0 })

    const action = decideAdaptiveSlimeAction(slime, {
      player: { x: 9, y: 2, alive: true },
    })

    expect(action).toEqual({ type: 'move', direction: { dx: -1, dy: 0 } })
  })

  it('réagit dès que le joueur entre dans les 6 cases', () => {
    const slime = makeSlime({ x: 2, y: 2 }, { dx: -1, dy: 0 })

    const action = decideAdaptiveSlimeAction(slime, {
      player: { x: 8, y: 2, alive: true },
    })

    expect(action).toEqual({ type: 'move', direction: { dx: 1, dy: 0 } })
  })
})

describe('Slime adaptatif — A2, prédiction', () => {
  it('vise la position actuelle sans historique (l’axe dominant gagne les égalités)', () => {
    const slime = makeSlime({ x: 4, y: 4 }, { dx: 0, dy: -1 })

    const action = decideAdaptiveSlimeAction(slime, {
      player: { x: 6, y: 6, alive: true },
    })

    expect(action).toEqual({ type: 'move', direction: { dx: 1, dy: 0 } })
  })

  it('vise la position PRÉDITE du fuyard (le slime l’attend au bout)', () => {
    const slime = makeSlime({ x: 4, y: 4 }, { dx: 0, dy: -1 })
    seedSamples(slime.brain.player, [{ x: 6, y: 4 }, { x: 6, y: 5 }], { x: 4, y: 4 })

    const action = decideAdaptiveSlimeAction(slime, {
      player: { x: 6, y: 6, alive: true },
    })

    expect(action).toEqual({ type: 'move', direction: { dx: 0, dy: 1 } })
  })
})

describe('Slime adaptatif — A3, environnement', () => {
  it('garde sa direction quand aucune case franchissable ne rapproche du joueur', () => {
    const slime = makeSlime({ x: 4, y: 4 }, { dx: 0, dy: 1 })

    const action = decideAdaptiveSlimeAction(slime, {
      player: { x: 5, y: 3, alive: true },
      isWalkable: () => false,
    })

    expect(action).toEqual({ type: 'move', direction: { dx: 0, dy: 1 } })
  })

  it('garde sa direction même quand la seule case libre ne rapproche pas', () => {
    const slime = makeSlime({ x: 4, y: 4 }, { dx: 0, dy: 1 })

    const action = decideAdaptiveSlimeAction(slime, {
      player: { x: 5, y: 3, alive: true },
      isWalkable: (pos) => pos.x === 3 && pos.y === 4,
    })

    expect(action).toEqual({ type: 'move', direction: { dx: 0, dy: 1 } })
  })
})

/* ============================================================
 * 8. GARDIEN ADAPTATIF
 * ============================================================ */

describe('Gardien adaptatif — garde-fous et pivot', () => {
  it("reste immobile s'il est mort", () => {
    const guardian = { ...makeGuardian({ x: 5, y: 5 }, { dx: 1, dy: 0 }, 2), isDead: true }

    const action = decideAdaptiveGuardianAction(guardian, { x: 6, y: 5 })

    expect(action).toEqual({ type: 'idle' })
  })

  it('pivote quand le bouclier n’est pas face au joueur', () => {
    const guardian = makeGuardian({ x: 5, y: 5 }, { dx: 1, dy: 0 }, 2)

    const action = decideAdaptiveGuardianAction(guardian, { x: 4, y: 5 })

    expect(action).toEqual({ type: 'rotate', direction: { dx: -1, dy: 0 } })
  })

  it('le pivot prime même avec un bouclier cassé', () => {
    const guardian = makeGuardian({ x: 5, y: 5 }, { dx: 1, dy: 0 }, 0)

    const action = decideAdaptiveGuardianAction(guardian, { x: 4, y: 5 })

    expect(action).toEqual({ type: 'rotate', direction: { dx: -1, dy: 0 } })
  })
})

describe('Gardien adaptatif — S1, discipline du bouclier', () => {
  it('avance vers le joueur quand le bouclier est plein', () => {
    const guardian = makeGuardian({ x: 5, y: 5 }, { dx: 1, dy: 0 }, 2)

    const action = decideAdaptiveGuardianAction(guardian, { x: 6, y: 5 })

    expect(action).toEqual({ type: 'move', direction: { dx: 1, dy: 0 } })
  })

  it('tient position (idle) quand le bouclier est endommagé', () => {
    const guardian = makeGuardian({ x: 5, y: 5 }, { dx: 1, dy: 0 }, 1)

    const action = decideAdaptiveGuardianAction(guardian, { x: 6, y: 5 })

    expect(action).toEqual({ type: 'idle' })
  })
})

describe('Gardien adaptatif — S2, joueur fonceur', () => {
  it('recule dès l’endommagement face à un joueur qui s’approche vite', () => {
    const guardian = makeGuardian({ x: 5, y: 5 }, { dx: 1, dy: 0 }, 1)
    seedSamples(guardian.brain.player, [{ x: 9, y: 5 }, { x: 7, y: 5 }], { x: 5, y: 5 })

    const action = decideAdaptiveGuardianAction(guardian, { x: 6, y: 5 })

    // Le recul (awayFromPlayer) produit dy: -0 ; toEqual le distinguerait
    // de 0, donc on compare par valeur absolue.
    expect(action.type).toBe('move')
    expect(action.direction?.dx).toBe(-1)
    expect(Math.abs(action.direction?.dy ?? 0)).toBe(0)
  })
})

describe('Gardien adaptatif — S3, recul', () => {
  it('recule en direction opposée au joueur quand le bouclier est cassé', () => {
    const guardian = makeGuardian({ x: 5, y: 5 }, { dx: 1, dy: 0 }, 0)

    const action = decideAdaptiveGuardianAction(guardian, { x: 6, y: 5 })

    // Le recul (awayFromPlayer) produit dy: -0 ; toEqual le distinguerait
    // de 0, donc on compare par valeur absolue.
    expect(action.type).toBe('move')
    expect(action.direction?.dx).toBe(-1)
    expect(Math.abs(action.direction?.dy ?? 0)).toBe(0)
  })
})

/* ============================================================
 * 9. REGISTRE — LES VERSIONS ADAPTATIVES
 * ============================================================ */

describe('registre — les versions adaptatives', () => {
  it('spawnBot("ghost") attache un brain vierge à l’entité', () => {
    const entity = spawnBot('ghost', 'g1', { x: 2, y: 2 })

    const brain = (entity as AdaptiveGhostMonster).brain
    expect(brain.blockedTicks).toBe(0)
    expect(brain.player.samples).toEqual([])
  })

  it('spawnBot("tracker") attache un brain vierge à l’entité', () => {
    const entity = spawnBot('tracker', 't1', { x: 2, y: 2 })

    const brain = (entity as AdaptiveTrackerMonster).brain
    expect(brain.player.samples).toEqual([])
  })

  it('chaque ennemi porte sa propre mémoire (aucun état partagé)', () => {
    const ghostA = createAdaptiveGhost('a', { x: 1, y: 1 })
    const ghostB = createAdaptiveGhost('b', { x: 2, y: 2 })

    observePlayer(ghostA.brain.player, { x: 3, y: 3 }, ghostA.position)

    expect(ghostA.brain.player.samples).toHaveLength(1)
    expect(ghostB.brain.player.samples).toEqual([])
  })

  it('ADAPTIVE_GHOST_DEFINITION : même type « ghost », la création attache le brain', () => {
    expect(ADAPTIVE_GHOST_DEFINITION.type).toBe('ghost')

    const entity = ADAPTIVE_GHOST_DEFINITION.create('g1', { x: 2, y: 2 })

    expect((entity as AdaptiveGhostMonster).brain).toBeDefined()
  })

  it('la stratégie de la définition consomme le brain de l’entité à chaque tick', () => {
    const entity = spawnBot('ghost', 'g1', { x: 2, y: 2 })
    const state: BotGameState = {
      map: buildMap(5, 5),
      players: [{ id: 'p1', position: { x: 4, y: 2 }, alive: true }],
      monsters: [entity],
      tick: 0,
    }

    ADAPTIVE_GHOST_DEFINITION.strategy.decide(state, 'g1')

    expect((entity as AdaptiveGhostMonster).brain.player.samples).toHaveLength(1)
  })
})
