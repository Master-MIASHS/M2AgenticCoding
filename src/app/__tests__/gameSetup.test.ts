import { describe, expect, it } from 'vitest'
import { TileType } from '../../../types/Map'
import { createMapForLevel, createPlayers } from '../gameSetup'

describe('gameSetup (adaptateur provisoire Lobby → partie)', () => {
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
})
