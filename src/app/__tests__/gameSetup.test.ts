import { describe, expect, it, vi } from 'vitest'
import { TileType } from '../../../types/Map'
import { createMapForLevel, createPlayers } from '../gameSetup'
import { generateDfsMap } from '../../generation/algorithms/dfs'
import { createRng } from '../../generation/rng'

describe('gameSetup (adaptateur provisoire Lobby → partie)', () => {
  it('génère réellement le niveau Hard avec le DFS et permet de placer deux joueurs', () => {
    const clock = vi.spyOn(Date, 'now').mockReturnValue(42)
    try {
      const map = createMapForLevel('volcanic-labyrinth')
      expect(map).toEqual(generateDfsMap({ width: 15, height: 13, rng: createRng(42) }))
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
