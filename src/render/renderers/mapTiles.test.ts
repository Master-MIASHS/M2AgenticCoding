import type Phaser from 'phaser'
import { describe, expect, it, vi } from 'vitest'
import { TileType, type Tile } from '../../../types/Map'
import {
  MAP_TILE_FRAMES,
  MAP_TILE_FRAME_SIZE,
  MAP_TILES_ASSET_PATH,
  MAP_TILES_TEXTURE_KEY,
  SPAWN_GLOW_FRAME_MS,
  WALL_SIDE,
  mapTileFrame,
  preloadMapTiles,
  spawnGlowFrame,
} from './mapTiles'

/** Planche de 9 colonnes × 8 lignes (voir src/render/sprites/tiles.mjs). */
const COLUMNS = 9
const FRAME_COUNT = COLUMNS * 8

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

describe('spawnGlowFrame', () => {
  it('alternates the two glow frames twice a second, as a pure function of scene time', () => {
    expect(SPAWN_GLOW_FRAME_MS).toBe(500)
    const frames = [0, 499, 500, 999, 1000, 1500].map(spawnGlowFrame)
    const [first, second] = MAP_TILE_FRAMES.spawn
    expect(frames).toEqual([first, first, second, second, first, second])
    expect(spawnGlowFrame(1234)).toBe(spawnGlowFrame(1234))
  })

  it('stays on the first frame for negative or non-finite times', () => {
    expect(spawnGlowFrame(-10)).toBe(MAP_TILE_FRAMES.spawn[0])
    expect(spawnGlowFrame(Number.NaN)).toBe(MAP_TILE_FRAMES.spawn[0])
  })
})

describe('mapTileFrame', () => {
  it('makes a spawn point glow with the scene time, leaving other tiles unchanged', () => {
    const tiles = map([[SPAWN, FLOOR, WALL, WALL_DESTRUCTIBLE]])

    expect(mapTileFrame(tiles, { x: 0, y: 0 }, 0)).toBe(MAP_TILE_FRAMES.spawn[0])
    expect(mapTileFrame(tiles, { x: 0, y: 0 }, SPAWN_GLOW_FRAME_MS)).toBe(MAP_TILE_FRAMES.spawn[1])
    for (const x of [1, 2, 3]) {
      expect(mapTileFrame(tiles, { x, y: 0 }, SPAWN_GLOW_FRAME_MS)).toBe(mapTileFrame(tiles, { x, y: 0 }))
    }
  })

  it('draws each kind of tile with its own frames', () => {
    const tiles = map([[WALL, WALL_DESTRUCTIBLE, SPAWN, FLOOR]])

    expect(MAP_TILE_FRAMES.wallFront).toContain(mapTileFrame(tiles, { x: 0, y: 0 }))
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

  it('varies floors and lone walls across the map, but always the same way for a given tile', () => {
    const size = 8
    const floors = map(Array.from({ length: size }, () => Array.from({ length: size }, () => FLOOR)))
    // Piliers isolés, une case sur deux : aucun mur ne touche un autre mur.
    const pillars = map(
      Array.from({ length: size }, (_, y) =>
        Array.from({ length: size }, (_, x) => (x % 2 === 0 && y % 2 === 0 ? WALL : FLOOR)),
      ),
    )
    const usedFloors = new Set<number>()
    const usedWalls = new Set<number>()

    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        usedFloors.add(mapTileFrame(floors, { x, y }))
        if (x % 2 === 0 && y % 2 === 0) usedWalls.add(mapTileFrame(pillars, { x, y }))
        expect(mapTileFrame(floors, { x, y })).toBe(mapTileFrame(floors, { x, y }))
      }
    }

    expect([...usedFloors].sort()).toEqual([...MAP_TILE_FRAMES.floor].sort())
    expect([...usedWalls].sort()).toEqual([...MAP_TILE_FRAMES.wallFront].sort())
  })

  it('shows only the top of a wall standing on another wall, so that a column reads as one wall', () => {
    const column = map([[FLOOR, WALL, FLOOR], [FLOOR, WALL, FLOOR], [FLOOR, WALL, FLOOR]])
    const open = WALL_SIDE.open

    expect(mapTileFrame(column, { x: 1, y: 0 })).toBe(MAP_TILE_FRAMES.wallTop[0] + 3 * open + open)
    expect(mapTileFrame(column, { x: 1, y: 1 })).toBe(MAP_TILE_FRAMES.wallTop[1] + 3 * open + open)
    // Le bas de la colonne montre sa face avant, sans bord haut puisqu'un mur le prolonge.
    expect(frontWallMask(mapTileFrame(column, { x: 1, y: 2 }))).toBe(4)
  })

  it('leaves out the edges between walls in a row, and keeps them where the row stops', () => {
    const row = map([[FLOOR, WALL, WALL, WALL, FLOOR]])

    expect(frontWallMask(mapTileFrame(row, { x: 1, y: 0 }))).toBe(1)
    expect(frontWallMask(mapTileFrame(row, { x: 2, y: 0 }))).toBe(2 + 1)
    expect(frontWallMask(mapTileFrame(row, { x: 3, y: 0 }))).toBe(2)
  })

  it('joins the corners of the outer wall with the walls on either side', () => {
    const room = map([
      [WALL, WALL, WALL],
      [WALL, FLOOR, WALL],
      [WALL, WALL, WALL],
    ])
    const { open, front, top } = WALL_SIDE

    // Coins du haut : dessus seul, raccordé à la rangée du haut (face avant visible).
    expect(mapTileFrame(room, { x: 0, y: 0 })).toBe(MAP_TILE_FRAMES.wallTop[0] + 3 * open + front)
    expect(mapTileFrame(room, { x: 2, y: 0 })).toBe(MAP_TILE_FRAMES.wallTop[0] + 3 * front + open)
    // Côtés : dessus seul, prolongé par le mur du dessus.
    expect(mapTileFrame(room, { x: 0, y: 1 })).toBe(MAP_TILE_FRAMES.wallTop[1] + 3 * open + open)
    // Coins du bas : face avant, raccordée au mur du dessus et à la rangée du bas.
    expect(frontWallMask(mapTileFrame(room, { x: 0, y: 2 }))).toBe(4 + 1)
    expect(frontWallMask(mapTileFrame(room, { x: 2, y: 2 }))).toBe(4 + 2)
    expect(frontWallMask(mapTileFrame(room, { x: 1, y: 2 }))).toBe(2 + 1)
    // Deux dessus côte à côte se rejoignent sans bord.
    const block = map([[WALL, WALL], [WALL, WALL]])
    expect(mapTileFrame(block, { x: 0, y: 0 })).toBe(MAP_TILE_FRAMES.wallTop[0] + 3 * open + top)
  })

  it('draws every wall neighbourhood with one of the wall frames of the sheet', () => {
    const wallFrames = new Set([
      ...MAP_TILE_FRAMES.wallFront.flatMap((first) => [0, 1, 2, 3, 4, 5, 6, 7].map((mask) => first + mask)),
      ...MAP_TILE_FRAMES.wallTop.flatMap((first) => [0, 1, 2, 3, 4, 5, 6, 7, 8].map((sides) => first + sides)),
    ])
    const used = new Set<number>()

    // Les 256 voisinages possibles d'un mur entouré de murs ou de sol.
    for (let pattern = 0; pattern < 256; pattern += 1) {
      const neighbours = [...Array(8).keys()].map((bit) => ((pattern >> bit) & 1 ? WALL : FLOOR))
      const tiles = map([neighbours.slice(0, 3), [neighbours[3], WALL, neighbours[4]], neighbours.slice(5)])
      const frame = mapTileFrame(tiles, { x: 1, y: 1 })
      expect(wallFrames).toContain(frame)
      used.add(frame)
    }

    // Une variante de face avant (8 frames) et les 18 dessus de mur.
    expect(used.size).toBe(8 + 18)
    expect(wallFrames.size).toBe(3 * 8 + 18)
    for (const frame of wallFrames) expect(frame).toBeLessThan(FRAME_COUNT)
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

/** Voisins d'un mur à face avant, lus dans sa colonne : 4 au-dessus, 2 à gauche, 1 à droite. */
function frontWallMask(frame: number): number {
  expect(MAP_TILE_FRAMES.wallFront).toContain(frame - (frame % COLUMNS))
  return frame % COLUMNS
}
