import { describe, expect, it } from 'vitest'
import type { Explosion } from '../../../types/Explosion'
import { TileType, type GameMap } from '../../../types/Map'
import type { Position } from '../../../types/Position'
import { cellsHitByExplosion } from './explosionCells'

function map(walls: readonly Position[] = [], size = 5): GameMap {
  const tiles = Array.from({ length: size }, () =>
    Array.from({ length: size }, () => TileType.FLOOR),
  )
  for (const wall of walls) {
    tiles[wall.y][wall.x] = TileType.WALL
  }
  return { width: size, height: size, tiles, spawnPoints: [] }
}

function explosion(position: Position, range: number): Explosion {
  return { id: 'explosion-1', position, range }
}

describe('cellsHitByExplosion', () => {
  it('returns the cross of tiles reached by the flame, in reading order', () => {
    expect(cellsHitByExplosion(explosion({ x: 2, y: 2 }, 1), map())).toEqual([
      { x: 2, y: 1 },
      { x: 1, y: 2 },
      { x: 2, y: 2 },
      { x: 3, y: 2 },
      { x: 2, y: 3 },
    ])
  })

  it('follows the Core rule: a wall stops the flame on its side', () => {
    const cells = cellsHitByExplosion(explosion({ x: 2, y: 2 }, 2), map([{ x: 3, y: 2 }]))

    expect(cells).toContainEqual({ x: 1, y: 2 })
    expect(cells).toContainEqual({ x: 0, y: 2 })
    expect(cells).not.toContainEqual({ x: 3, y: 2 })
    expect(cells).not.toContainEqual({ x: 4, y: 2 })
  })

  it('never returns a tile outside the map', () => {
    const cells = cellsHitByExplosion(explosion({ x: 0, y: 0 }, 2), map())

    expect(cells).toEqual([
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 2, y: 0 },
      { x: 0, y: 1 },
      { x: 0, y: 2 },
    ])
  })
})
