import { describe, expect, it, vi } from 'vitest'
import { LEVELS } from '../levels'
import { TileType } from '../../../types/Map'
import { createEnemies, createMapForLevel, createPlayers, MIN_ENEMY_DISTANCE, SOLO_ENEMY_TYPES } from '../gameSetup'
import { generateMap } from '../../generation/generateMap'

describe('gameSetup (adaptateur provisoire Lobby → partie)', () => {
  it('génère réellement le niveau Hard avec le DFS et permet de placer deux joueurs', () => {
    const clock = vi.spyOn(Date, 'now').mockReturnValue(42)
    try {
      const map = createMapForLevel('volcanic-labyrinth')
      expect(map).toEqual(generateMap({ width: 15, height: 13, difficulty: 'dfs', seed: 42 }))
      expect(map).not.toEqual(generateMap({ width: 15, height: 13, difficulty: 'random', seed: 42 }))
      const players = createPlayers(map, 2)
      expect(players).toHaveLength(2)
      expect(players[0].position).not.toEqual(players[1].position)
      for (const player of players) {
        expect(map.tiles[player.position.y][player.position.x]).toBe(TileType.SPAWN)
      }
    } finally {
      clock.mockRestore()
    }
  })

  it('utilise l’automate cellulaire pour le niveau Facile', () => {
    const clock = vi.spyOn(Date, 'now').mockReturnValue(7)
    try {
      expect(createMapForLevel('training-ground')).toEqual(
        generateMap({ width: 11, height: 9, difficulty: 'cellular', seed: 7 }),
      )
    } finally {
      clock.mockRestore()
    }
  })

  it('utilise Prim pour le niveau Moyen', () => {
    const clock = vi.spyOn(Date, 'now').mockReturnValue(7)
    try {
      expect(createMapForLevel('abandoned-factory')).toEqual(
        generateMap({ width: 13, height: 11, difficulty: 'prim', seed: 7 }),
      )
    } finally {
      clock.mockRestore()
    }
  })

  it('donne une taille de carte par niveau, et une taille par défaut sinon', () => {
    for (const level of LEVELS) {
      const map = createMapForLevel(level.id)
      expect(map).toMatchObject(level.size)
      expect(map.tiles).toHaveLength(level.size.height)
      expect(map.tiles.every(row => row.length === level.size.width)).toBe(true)
    }
    expect(createMapForLevel('inconnu')).toMatchObject({ width: 11, height: 9 })
  })

  it('place un joueur vivant par point d’apparition, dans la limite de playerCount', () => {
    const map = createMapForLevel('training-ground')
    const players = createPlayers(map, 2)

    expect(players.map((p) => p.id)).toEqual(['p1', 'p2'])
    expect(new Set(players.map(p => JSON.stringify(p.position))).size).toBe(2)
    for (const p of players) {
      expect(p.alive).toBe(true)
      expect(map.tiles[p.position.y][p.position.x]).toBe(TileType.SPAWN)
    }
    expect(createPlayers(map, 1)).toHaveLength(1)
  })

  it('ne partage pas les positions avec la carte', () => {
    const map = createMapForLevel('training-ground')
    const [p1] = createPlayers(map, 1)
    p1.position.x = 99
    expect(map.spawnPoints[0].x).not.toBe(99)
  })

  it('en solo, fait apparaître les six types d’ennemis', () => {
    const enemies = createEnemies(createMapForLevel('training-ground'), 1)

    expect(enemies.map((e) => e.type)).toEqual([...SOLO_ENEMY_TYPES])
    expect([...SOLO_ENEMY_TYPES].sort()).toEqual(['bomber', 'gardien', 'ghost', 'slime', 'sprinter', 'tracker'])
    expect(new Set(enemies.map((e) => e.id)).size).toBe(enemies.length)
  })

  it.each(['training-ground', 'volcanic-labyrinth'])(
    'sur %s, place les ennemis sur des cases libres, distinctes et loin du joueur',
    (levelId) => {
      const map = createMapForLevel(levelId)
      const [player] = createPlayers(map, 1)
      const enemies = createEnemies(map, 1)

      // Sur une petite carte, moins d'ennemis plutôt qu'un ennemi trop près du joueur.
      expect(enemies.length).toBeGreaterThan(0)
      expect(enemies.length).toBeLessThanOrEqual(SOLO_ENEMY_TYPES.length)
      expect(new Set(enemies.map((e) => `${e.position.x},${e.position.y}`)).size).toBe(enemies.length)
      for (const enemy of enemies) {
        expect(enemy.alive).toBe(true)
        expect([TileType.FLOOR, TileType.SPAWN]).toContain(map.tiles[enemy.position.y][enemy.position.x])
        const distance =
          Math.abs(enemy.position.x - player.position.x) + Math.abs(enemy.position.y - player.position.y)
        expect(distance).toBeGreaterThanOrEqual(MIN_ENEMY_DISTANCE)
      }
    },
  )

  it('utilise d’abord les spawns libres assez loin du joueur', () => {
    const map = createMapForLevel('volcanic-labyrinth')
    const [player] = createPlayers(map, 1)
    const farSpawns = map.spawnPoints
      .slice(1)
      .filter((p) => Math.abs(p.x - player.position.x) + Math.abs(p.y - player.position.y) >= MIN_ENEMY_DISTANCE)
    const enemies = createEnemies(map, 1)
    expect(enemies.slice(0, farSpawns.length).map((e) => e.position)).toEqual(farSpawns)
  })

  it('n’utilise jamais un spawn libre trop proche du joueur', () => {
    const map = createMapForLevel('training-ground')
    const [player] = createPlayers(map, 1)
    // Spawn libre forcé juste à côté du joueur : il doit être écarté.
    map.spawnPoints = [player.position, { x: player.position.x + 1, y: player.position.y }, ...map.spawnPoints.slice(1)]
    for (const enemy of createEnemies(map, 1)) {
      expect(
        Math.abs(enemy.position.x - player.position.x) + Math.abs(enemy.position.y - player.position.y),
      ).toBeGreaterThanOrEqual(MIN_ENEMY_DISTANCE)
    }
  })

  it('à deux joueurs, pas d’ennemis : la partie reste un duel', () => {
    expect(createEnemies(createMapForLevel('training-ground'), 2)).toEqual([])
  })

  it('complète avec des cases de sol quand les spawns manquent, sans partager les positions', () => {
    const map = createMapForLevel('training-ground')
    map.spawnPoints = map.spawnPoints.slice(0, 2)
    const enemies = createEnemies(map, 1)
    expect(enemies).toHaveLength(SOLO_ENEMY_TYPES.length)
    enemies[0].position.x = 99
    expect(map.spawnPoints[1].x).not.toBe(99)
  })

  it('ne place pas d’ennemi s’il n’y a aucune case libre assez loin', () => {
    const map = createMapForLevel('training-ground')
    const [player] = createPlayers(map, 1)
    map.spawnPoints = [player.position]
    map.tiles = map.tiles.map((row, y) =>
      row.map((tile, x) => (x === player.position.x && y === player.position.y ? tile : TileType.WALL)),
    )
    expect(createEnemies(map, 1)).toEqual([])
  })

  it('si moins de six cases admissibles, les ennemis restent distincts et n’excèdent pas les cases disponibles', () => {
    const map = createMapForLevel('training-ground')
    const [player] = createPlayers(map, 1)

    // Unique zone accessible depuis le joueur : un couloir de 5 cases + 1 branche,
    // dont seules les 3 cases les plus éloignées sont à ≥ MIN_ENEMY_DISTANCE.
    const dirX = player.position.x < map.width / 2 ? 1 : -1
    const open = new Set<string>(
      [1, 2, 3, 4, 5].map((d) => `${player.position.x + dirX * d},${player.position.y}`),
    )
    open.add(`${player.position.x + dirX * 5},${player.position.y + 1}`)
    map.tiles = map.tiles.map((row, y) =>
      row.map((tile, x) => {
        if (x === player.position.x && y === player.position.y) return tile
        return open.has(`${x},${y}`) ? TileType.FLOOR : TileType.WALL
      }),
    )
    map.spawnPoints = [player.position]

    const enemies = createEnemies(map, 1)

    expect(enemies).toHaveLength(3)
    expect(new Set(enemies.map((e) => `${e.position.x},${e.position.y}`)).size).toBe(enemies.length)
    for (const enemy of enemies) {
      expect(map.tiles[enemy.position.y][enemy.position.x]).toBe(TileType.FLOOR)
      const distance =
        Math.abs(enemy.position.x - player.position.x) + Math.abs(enemy.position.y - player.position.y)
      expect(distance).toBeGreaterThanOrEqual(MIN_ENEMY_DISTANCE)
    }
  })
})
