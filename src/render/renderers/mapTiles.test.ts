import type Phaser from 'phaser'
import { describe, expect, it, vi } from 'vitest'
import { TileType, type Tile } from '../../../types/Map'
import {
  MAP_TILE_FRAMES,
  MAP_TILE_FRAME_SIZE,
  MAP_TILES_ASSET_PATH,
  MAP_TILES_TEXTURE_KEY,
  mapTileFrame,
  preloadMapTiles,
} from './mapTiles'

/** Planche de 5 colonnes × 4 lignes (voir src/render/sprites/tiles.mjs). */
const FRAME_COUNT = 5 * 4

const { FLOOR, WALL, WALL_DESTRUCTIBLE, SPAWN } = TileType

function map(tiles: Tile[][]) {
  return { tiles }
}

describe('preloadMapTiles', () => {
  it('loads the sheet as 32 px frames only when the texture is missing', () => {
    const sceneWith = (loaded: boolean) => ({
      textures: { exists: vi.fn(() => loaded) },
      load: { spritesheet: vi.fn() },
    })

    const missing = sceneWith(false)
    preloadMapTiles(missing as unknown as Phaser.Scene)
    expect(missing.load.spritesheet).toHaveBeenCalledWith(MAP_TILES_TEXTURE_KEY, MAP_TILES_ASSET_PATH, {
      frameWidth: MAP_TILE_FRAME_SIZE,
      frameHeight: MAP_TILE_FRAME_SIZE,
    })

    const loaded = sceneWith(true)
    preloadMapTiles(loaded as unknown as Phaser.Scene)
    expect(loaded.load.spritesheet).not.toHaveBeenCalled()
  })
})

describe('mapTileFrame', () => {
  it('draws each kind of tile with its own frames', () => {
    const tiles = map([[WALL, WALL_DESTRUCTIBLE, SPAWN, FLOOR]])

    expect(MAP_TILE_FRAMES.wall).toContain(mapTileFrame(tiles, { x: 0, y: 0 }))
    expect(mapTileFrame(tiles, { x: 1, y: 0 })).toBe(MAP_TILE_FRAMES.crate)
    expect(mapTileFrame(tiles, { x: 2, y: 0 })).toBe(MAP_TILE_FRAMES.spawn[0])
    expect(MAP_TILE_FRAMES.floor).toContain(mapTileFrame(tiles, { x: 3, y: 0 }))
  })

  it('shades the floor right under a wall or a crate, and nowhere else', () => {
    const tiles = map([
      [WALL, WALL_DESTRUCTIBLE, SPAWN, FLOOR],
      [FLOOR, FLOOR, FLOOR, FLOOR],
    ])

    expect(mapTileFrame(tiles, { x: 0, y: 1 })).toBe(MAP_TILE_FRAMES.floorShadowed)
    expect(mapTileFrame(tiles, { x: 1, y: 1 })).toBe(MAP_TILE_FRAMES.floorShadowed)
    expect(mapTileFrame(tiles, { x: 2, y: 1 })).not.toBe(MAP_TILE_FRAMES.floorShadowed)
    expect(mapTileFrame(tiles, { x: 3, y: 1 })).not.toBe(MAP_TILE_FRAMES.floorShadowed)
  })

  it('varies floors and walls across the map, but always the same way for a given tile', () => {
    const size = 8
    const floors = map(Array.from({ length: size }, () => Array.from({ length: size }, () => FLOOR)))
    const walls = map(Array.from({ length: size }, () => Array.from({ length: size }, () => WALL)))
    const usedFloors = new Set<number>()
    const usedWalls = new Set<number>()

    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        usedFloors.add(mapTileFrame(floors, { x, y }))
        usedWalls.add(mapTileFrame(walls, { x, y }))
        expect(mapTileFrame(floors, { x, y })).toBe(mapTileFrame(floors, { x, y }))
      }
    }

    expect([...usedFloors].sort()).toEqual([...MAP_TILE_FRAMES.floor].sort())
    expect([...usedWalls].sort()).toEqual([...MAP_TILE_FRAMES.wall].sort())
  })

  it('treats a position outside the map as plain floor', () => {
    expect(MAP_TILE_FRAMES.floor).toContain(mapTileFrame(map([[WALL]]), { x: 3, y: -2 }))
  })

  it('only points at frames that exist in the sheet', () => {
    const frames = Object.values(MAP_TILE_FRAMES).flat()

    expect(new Set(frames).size).toBe(frames.length)
    for (const frame of frames) {
      expect(frame).toBeGreaterThanOrEqual(0)
      expect(frame).toBeLessThan(FRAME_COUNT)
    }
  })
})
