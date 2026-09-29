// Tests du Ghost / Fantôme.
//
// Ghost.ts importe `types/Map` et `types/Position`, qui sont encore des
// fichiers `// TODO` vides (phase 0, équipe Core/Rules). En attendant, on
// fournit ici un faux `types/Map` avec vi.mock : les tests tournent sans
// modifier le périmètre de Core.
// TODO: supprimer ce vi.mock dès que Core aura écrit types/Map.ts.

import { afterEach, describe, expect, it, vi } from 'vitest'

// La factory de vi.mock est hoistée : elle ne peut pas lire une variable du fichier,
// d'où la duplication volontaire des valeurs ci-dessous.
vi.mock('../../types/Map', () => ({
  TileType: { FLOOR: 0, WALL: 1, DESTRUCTIBLE: 2, SPAWN: 3 },
}))
vi.mock('../../types/Position', () => ({}))

const TileType = { FLOOR: 0, WALL: 1, DESTRUCTIBLE: 2, SPAWN: 3 } as const

import {
  GHOST_STATS,
  GhostBotStrategy,
  MONSTER_REGISTRY,
  canMonsterEnterTile,
  canPassThroughDestructibleWalls,
  createGhost,
  getStrategyFor,
  spawnMonster,
} from '../strategies/GhostBot'
import type { GameState, Monster } from '../strategies/GhostBot'

const { FLOOR, WALL, DESTRUCTIBLE, SPAWN } = TileType

/**
 * Petite carte 5x3 :
 *   # # # # #
 *   # . D . #      D = mur destructible, S = spawn
 *   # S . # #
 */
function makeMap() {
  return {
    width: 5,
    height: 3,
    tiles: [
      [WALL, WALL, WALL, WALL, WALL],
      [WALL, FLOOR, DESTRUCTIBLE, FLOOR, WALL],
      [WALL, SPAWN, FLOOR, WALL, WALL],
    ],
  }
}

function makeState(ghost: Monster, players: GameState['players'] = []): GameState {
  return { map: makeMap() as GameState['map'], monsters: [ghost], players, tick: 0 }
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('createGhost', () => {
  it('respecte la fiche du tableau des ennemis', () => {
    const ghost = createGhost('g1', { x: 1, y: 1 })

    expect(ghost.type).toBe('ghost')
    expect(ghost.difficulty).toBe('Facile')
    expect(ghost.alive).toBe(true)
    expect(ghost.stats).toEqual({ speed: 0.5, hp: 1, damage: 1, dropRate: 0 })
    expect(ghost.abilities).toContain('can_pass_through_destructible_wall')
    expect(GHOST_STATS.speed).toBe(0.5)
  })

  it('copie la position au lieu de la partager', () => {
    const spawn = { x: 2, y: 2 }
    const ghost = createGhost('g1', spawn)

    spawn.x = 99

    expect(ghost.position).toEqual({ x: 2, y: 2 })
  })
})

describe('canMonsterEnterTile — capacité can_pass_through_destructible_wall', () => {
  const ghost = createGhost('g1', { x: 1, y: 1 })
  const normalMonster = { abilities: ['none' as const] }

  it('traverse un mur destructible', () => {
    expect(canMonsterEnterTile(makeMap() as never, { x: 2, y: 1 }, ghost)).toBe(true)
  })

  it('ne traverse jamais un mur indestructible', () => {
    expect(canMonsterEnterTile(makeMap() as never, { x: 0, y: 1 }, ghost)).toBe(false)
  })

  it('bloque un monstre sans la capacité devant un mur destructible', () => {
    expect(canMonsterEnterTile(makeMap() as never, { x: 2, y: 1 }, normalMonster)).toBe(false)
  })

  it('marche sur le sol et sur les spawns', () => {
    expect(canMonsterEnterTile(makeMap() as never, { x: 1, y: 1 }, ghost)).toBe(true)
    expect(canMonsterEnterTile(makeMap() as never, { x: 1, y: 2 }, ghost)).toBe(true)
  })

  it('ne sort pas de la carte', () => {
    expect(canMonsterEnterTile(makeMap() as never, { x: -1, y: 1 }, ghost)).toBe(false)
    expect(canMonsterEnterTile(makeMap() as never, { x: 1, y: 3 }, ghost)).toBe(false)
  })

  it('reconnaît la capacité sur le monstre', () => {
    expect(canPassThroughDestructibleWalls(ghost)).toBe(true)
    expect(canPassThroughDestructibleWalls(normalMonster as Monster)).toBe(false)
  })
})

describe('GhostBotStrategy.decide', () => {
  it('ne bouge pas quand le ghost est mort', () => {
    const ghost = { ...createGhost('g1', { x: 1, y: 1 }), alive: false }
    const state = makeState(ghost, [{ id: 'p1', position: { x: 3, y: 1 }, alive: true }])

    expect(GhostBotStrategy.decide(state, 'g1')).toEqual({ monsterId: 'g1', direction: 'none' })
  })

  it('ne bouge pas quand le ghost n existe pas', () => {
    const state = makeState(createGhost('g1', { x: 1, y: 1 }))

    expect(GhostBotStrategy.decide(state, 'inconnu')).toEqual({
      monsterId: 'inconnu',
      direction: 'none',
    })
  })

  it('traverse le mur destructible pour aller vers le joueur', () => {
    const ghost = createGhost('g1', { x: 1, y: 1 })
    const state = makeState(ghost, [{ id: 'p1', position: { x: 3, y: 1 }, alive: true }])

    // à droite : mur destructible traversable et plus proche du joueur
    expect(GhostBotStrategy.decide(state, 'g1').direction).toBe('right')
  })

  it('vise le joueur vivant le plus proche et ignore les morts', () => {
    const ghost = createGhost('g1', { x: 2, y: 1 })
    const state = makeState(ghost, [
      { id: 'p1', position: { x: 1, y: 1 }, alive: true },
      { id: 'p2', position: { x: 3, y: 1 }, alive: false },
    ])

    expect(GhostBotStrategy.decide(state, 'g1').direction).toBe('left')
  })

  it('choisit une direction traversable au hasard quand il ne reste aucun joueur', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)
    const ghost = createGhost('g1', { x: 1, y: 1 })
    const state = makeState(ghost, [])

    const action = GhostBotStrategy.decide(state, 'g1')

    // en haut c est un mur indestructible : il ne doit jamais être choisi
    expect(action.direction).not.toBe('up')
    expect(['down', 'left', 'right']).toContain(action.direction)
  })

  it('ne bouge pas quand il est totalement enfermé par des murs indestructibles', () => {
    const ghost = createGhost('g1', { x: 1, y: 1 })
    const state = makeState(ghost, [{ id: 'p1', position: { x: 3, y: 1 }, alive: true }])
    state.map = {
      width: 3,
      height: 3,
      tiles: [
        [WALL, WALL, WALL],
        [WALL, FLOOR, WALL],
        [WALL, WALL, WALL],
      ],
    } as GameState['map']

    expect(GhostBotStrategy.decide(state, 'g1').direction).toBe('none')
  })
})

describe('registre de monstres', () => {
  it('contient le ghost', () => {
    expect(MONSTER_REGISTRY.ghost.type).toBe('ghost')
    expect(getStrategyFor('ghost')).toBe(GhostBotStrategy)
  })

  it('crée un ghost via le spawner', () => {
    expect(spawnMonster('ghost', 'g2', { x: 1, y: 2 }).id).toBe('g2')
  })

  it('refuse un type de monstre inconnu', () => {
    expect(() => spawnMonster('dragon', 'd1', { x: 0, y: 0 })).toThrow(/inconnu/)
    expect(() => getStrategyFor('dragon')).toThrow(/Aucune stratégie/)
  })
})
