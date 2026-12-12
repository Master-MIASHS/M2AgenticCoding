import { afterEach, describe, expect, it, vi } from 'vitest'
import { LEVELS, findLevel } from '../levels'
import { TileType } from '../../../types/Map'
import type { Position } from '../../../types/Position'
import {
  createEnemies,
  createGame,
  createMapForLevel,
  createPlayers,
  MIN_ENEMY_DISTANCE,
  resolveEnemyType,
} from '../gameSetup'
import { generateMap } from '../../generation/generateMap'
import { spawnableBotTypes } from '../../bots/registry'
import { BOMB_DEFAULT_RANGE, BOMB_MAX_PER_PLAYER, DEFAULT_SUDDEN_DEATH, PLAYER_MAX_HEALTH } from '../../objects/config'
import { planCrateContents } from '../../objects/itemDrop'

const SEEDS = Array.from({ length: 200 }, (_, i) => i + 1)
const dist = (a: Position, b: Position) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y)
const ORTHOGONAL = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const

afterEach(() => vi.restoreAllMocks())

describe('createPlayers — stats de départ', () => {
  it('donne à chaque joueur 3 PV et les stats de bombe par défaut de la config', () => {
    const map = createMapForLevel('training-ground', 42)
    for (const player of createPlayers(map, 2)) {
      expect(player.health).toBe(PLAYER_MAX_HEALTH)
      expect(player.maxHealth).toBe(PLAYER_MAX_HEALTH)
      expect(player.bombRange).toBe(BOMB_DEFAULT_RANGE)
      expect(player.bombCapacity).toBe(BOMB_MAX_PER_PLAYER)
    }
  })
})

describe('zone de sécurité au départ', () => {
  it('la distance minimale ennemi/joueur vaut la portée par défaut + 1', () => {
    expect(MIN_ENEMY_DISTANCE).toBe(BOMB_DEFAULT_RANGE + 1)
  })

  it.each(LEVELS.map((l) => l.id))('%s × 200 seeds : tous les ennemis à ≥ MIN_ENEMY_DISTANCE du joueur', (levelId) => {
    for (const seed of SEEDS) {
      const game = createGame({ levelId, playerCount: 1, seed })
      const [player] = game.players
      for (const enemy of game.enemies) {
        expect(dist(enemy.position, player.position), `seed ${seed}, ${enemy.id}`).toBeGreaterThanOrEqual(
          MIN_ENEMY_DISTANCE,
        )
      }
    }
  })

  it.each(LEVELS.flatMap((l) => ([1, 2] as const).map((n) => [l.id, n] as const)))(
    '%s, %i joueur(s) × 200 seeds : aucun mur cassable collé à un départ, murs fixes intacts',
    (levelId, playerCount) => {
      const level = findLevel(levelId)!
      for (const seed of SEEDS) {
        const raw = createMapForLevel(levelId, seed)
        const { map, players } = createGame({ levelId, playerCount, seed })
        for (const player of players) {
          for (const [dx, dy] of ORTHOGONAL) {
            const tile = map.tiles[player.position.y + dy]?.[player.position.x + dx]
            expect(tile, `seed ${seed}`).not.toBe(TileType.WALL_DESTRUCTIBLE)
          }
        }
        // Seuls des murs cassables voisins d'un départ ont changé, et en sol.
        for (let y = 0; y < level.size.height; y++) {
          for (let x = 0; x < level.size.width; x++) {
            if (raw.tiles[y][x] === map.tiles[y][x]) continue
            expect(raw.tiles[y][x]).toBe(TileType.WALL_DESTRUCTIBLE)
            expect(map.tiles[y][x]).toBe(TileType.FLOOR)
            expect(players.some((p) => dist(p.position, { x, y }) === 1)).toBe(true)
          }
        }
      }
    },
  )

  it('libère effectivement des murs cassables collés au départ sur au moins une seed', () => {
    const cleared = SEEDS.some((seed) => {
      const raw = createMapForLevel('abandoned-factory', seed)
      const { map } = createGame({ levelId: 'abandoned-factory', playerCount: 1, seed })
      return JSON.stringify(raw.tiles) !== JSON.stringify(map.tiles)
    })
    expect(cleared).toBe(true)
  })
})

describe('ennemis prédéfinis par niveau', () => {
  it('Facile 3, Moyen 5, Difficile 6, dans cet ordre', () => {
    expect(findLevel('training-ground')!.enemies).toEqual(['ghost', 'slime', 'tracker'])
    expect(findLevel('abandoned-factory')!.enemies).toEqual(['ghost', 'slime', 'tracker', 'bomber', 'gardien'])
    expect(findLevel('volcanic-labyrinth')!.enemies).toEqual([
      'ghost',
      'slime',
      'tracker',
      'bomber',
      'gardien',
      'sprinter',
    ])
  })

  it.each(LEVELS.map((l) => l.id))('%s : la partie solo a exactement les ennemis du niveau (seed 42)', (levelId) => {
    const game = createGame({ levelId, playerCount: 1, seed: 42 })
    expect(game.enemies.map((e) => e.type)).toEqual(findLevel(levelId)!.enemies)
  })

  it('moins d’ennemis plutôt que trop près quand la place manque', () => {
    const map = createMapForLevel('training-ground', 42)
    const [player] = createPlayers(map, 1)
    map.spawnPoints = [player.position]
    map.tiles = map.tiles.map((row, y) =>
      row.map((tile, x) => (x === player.position.x && y === player.position.y ? tile : TileType.WALL)),
    )
    expect(createEnemies(map, 1, ['ghost', 'slime', 'tracker'])).toEqual([])
  })

  it('à deux joueurs, pas d’ennemis', () => {
    expect(createGame({ levelId: 'volcanic-labyrinth', playerCount: 2, seed: 42 }).enemies).toEqual([])
  })
})

describe('seed de la partie', () => {
  it.each(LEVELS.map((l) => l.id))('%s : même seed → même carte et mêmes ennemis', (levelId) => {
    const a = createGame({ levelId, playerCount: 1, seed: 1234 })
    const b = createGame({ levelId, playerCount: 1, seed: 1234 })
    expect(a.seed).toBe(1234)
    expect(b.map).toEqual(a.map)
    expect(b.enemies).toEqual(a.enemies)
  })

  it('transmet la seed à generateMap', () => {
    const level = findLevel('volcanic-labyrinth')!
    expect(createMapForLevel(level.id, 99)).toEqual(generateMap({ ...level.size, difficulty: 'dfs', seed: 99 }))
  })

  it('sans seed, utilise Date.now() et expose la seed utilisée', () => {
    vi.spyOn(Date, 'now').mockReturnValue(777)
    const game = createGame({ levelId: 'training-ground', playerCount: 1 })
    expect(game.seed).toBe(777)
    expect(game.map).toEqual(createGame({ levelId: 'training-ground', playerCount: 1, seed: 777 }).map)
  })
})

describe('mode des ennemis', () => {
  it('base : type de base inchangé', () => {
    expect(resolveEnemyType('slime', 'base')).toBe('slime')
  })

  it('utilise la variante si spawnBot sait la créer', () => {
    expect(resolveEnemyType('ghost', 'adaptive', ['ghost', 'adaptive-ghost'])).toBe('adaptive-ghost')
    expect(resolveEnemyType('ghost', 'rl', ['ghost', 'rl-ghost'])).toBe('rl-ghost')
  })

  it('retombe sur le type de base si la variante n’est pas instanciable', () => {
    expect(resolveEnemyType('slime', 'adaptive', ['slime', 'adaptive-ghost'])).toBe('slime')
    expect(resolveEnemyType('slime', 'rl', ['slime'])).toBe('slime')
  })

  it.each(['adaptive', 'rl'] as const)('%s : chaque ennemi créé est instanciable (variante ou repli)', (enemyMode) => {
    const spawnable = spawnableBotTypes()
    const game = createGame({ levelId: 'volcanic-labyrinth', playerCount: 1, seed: 42, enemyMode })
    const bases = findLevel('volcanic-labyrinth')!.enemies
    expect(game.enemies).toHaveLength(bases.length)
    game.enemies.forEach((enemy, i) => {
      const variant = `${enemyMode}-${bases[i]}`
      expect(enemy.type).toBe(spawnable.includes(variant) ? variant : bases[i])
    })
  })
})

describe('règles de la partie (mort subite, caisses spéciales, statistiques)', () => {
  it.each([1, 2] as const)('%i joueur(s) : mort subite par défaut, statistiques suivies', (playerCount) => {
    const game = createGame({ levelId: 'abandoned-factory', playerCount, seed: 5 })
    expect(game.rules.suddenDeath).toEqual(DEFAULT_SUDDEN_DEATH)
    expect(game.rules.trackStats).toBe(true)
  })

  it.each([1, 2] as const)('%i joueur(s) : contenu des caisses planifié sur la carte finale, autour des départs réels', (playerCount) => {
    const game = createGame({ levelId: 'abandoned-factory', playerCount, seed: 5 })
    const playerStarts = game.players.map((p) => p.position)
    expect(game.rules.crateContents).toEqual(planCrateContents(game.map, 5, { playerStarts }))
    // Un bonus garanti, et au moins une caisse piégée sur ce niveau.
    const contents = Object.values(game.rules.crateContents ?? {})
    expect(contents.filter((c) => c === 'item')).toHaveLength(1)
    expect(contents).toContain('trap')
  })
})
