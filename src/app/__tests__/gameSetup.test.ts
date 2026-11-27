import { describe, expect, it } from 'vitest'
import { LEVELS } from '../levels'
import { TileType } from '../../../types/Map'
import { createEnemies, createMapForLevel, createPlayers, SOLO_ENEMY_TYPES } from '../gameSetup'

describe('gameSetup (adaptateur provisoire Lobby → partie)', () => {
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

