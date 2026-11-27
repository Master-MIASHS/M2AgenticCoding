import { describe, expect, it } from 'vitest'
import { levels, prepareGame } from '../levels'
import { TileType } from '../../../types/Map'

describe('Préparation des niveaux', () => {
  for (const level of levels) {
    for (const playerCount of [1, 2] as const) {
      it(level.id + ' / ' + playerCount + ' joueurs', () => {
        const { map, players } = prepareGame({ levelId: level.id, playerCount })
        expect(map.width).toBe(level.width)
        expect(map.height).toBe(level.height)
        expect(map.tiles).toHaveLength(level.height)
        expect(map.tiles.every(row => row.length === level.width)).toBe(true)
        expect(players).toHaveLength(playerCount)
        expect(new Set(players.map(p => JSON.stringify(p.position))).size).toBe(playerCount)
        for (const player of players) {
          expect(map.tiles[player.position.y][player.position.x]).toBe(TileType.SPAWN)
          expect(player.alive).toBe(true)
        }
      })
    }
  }
  it('refuse un niveau inconnu', () => {
    expect(() => prepareGame({ levelId: 'inconnu', playerCount: 1 })).toThrow('Niveau inconnu')
  })
  it('prépare des parties indépendantes', () => {
    const config = { levelId: levels[0].id, playerCount: 2 as const }
    const first = prepareGame(config), second = prepareGame(config)
    first.players[0].position.x = 99
    first.map.tiles[1][1] = TileType.WALL
    expect(second.players[0].position.x).toBe(1)
    expect(second.map.tiles[1][1]).toBe(TileType.SPAWN)
  })
})
