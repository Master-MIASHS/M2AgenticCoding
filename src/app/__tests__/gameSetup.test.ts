import { describe, expect, it, vi } from 'vitest'
import { TileType } from '../../../types/Map'
import { createEnemies, createMapForLevel, createPlayers, SOLO_ENEMY_TYPES } from '../gameSetup'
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
    expect(createMapForLevel('training-ground')).toMatchObject({ width: 11, height: 9 })
    expect(createMapForLevel('volcanic-labyrinth')).toMatchObject({ width: 15, height: 13 })
    expect(createMapForLevel('inconnu')).toMatchObject({ width: 11, height: 9 })
  })

  it('place un joueur vivant par point d’apparition, dans la limite de playerCount', () => {
    const map = createMapForLevel('training-ground')
    const players = createPlayers(map, 2)

    expect(players.map((p) => p.id)).toEqual(['p1', 'p2'])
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

  it('en solo, place Ghost et Tracker sur des spawns libres, distincts du joueur', () => {
    const map = createMapForLevel('training-ground')
    const [player] = createPlayers(map, 1)
    const enemies = createEnemies(map, 1)

    expect(enemies.map((e) => e.type)).toEqual([...SOLO_ENEMY_TYPES])
    expect(new Set(enemies.map((e) => e.id)).size).toBe(enemies.length)
    for (const enemy of enemies) {
      expect(enemy.alive).toBe(true)
      expect(map.tiles[enemy.position.y][enemy.position.x]).toBe(TileType.SPAWN)
      expect(enemy.position).not.toEqual(player.position)
    }
  })

  it('à deux joueurs, pas d’ennemis : la partie reste un duel', () => {
    expect(createEnemies(createMapForLevel('training-ground'), 2)).toEqual([])
  })

  it('ne place pas plus d’ennemis qu’il n’y a de spawns libres, sans partager les positions', () => {
    const map = createMapForLevel('training-ground')
    map.spawnPoints = map.spawnPoints.slice(0, 2)
    const enemies = createEnemies(map, 1)
    expect(enemies).toHaveLength(1)
    enemies[0].position.x = 99
    expect(map.spawnPoints[1].x).not.toBe(99)
  })
})

