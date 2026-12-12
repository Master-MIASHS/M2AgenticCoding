import type Phaser from 'phaser'
import { describe, expect, it, vi } from 'vitest'
import type { GameState } from '../../../types/GameState'
import { TileType, type Tile } from '../../../types/Map'
import { MapRenderer } from './MapRenderer'
import {
  CRATE_BREAKING_STEP_MS,
  MAP_TILE_FRAMES,
  MAP_TILES_TEXTURE_KEY,
  SPAWN_GLOW_FRAME_MS,
  mapTileFrame,
} from './mapTiles'

const { FLOOR, WALL, WALL_DESTRUCTIBLE, SPAWN } = TileType

/** Valeur de Phaser.Textures.FilterMode.NEAREST. */
const NEAREST_FILTER = 1

interface ImageMock {
  readonly x: number
  readonly y: number
  readonly texture: string
  frame: number
  readonly setFrame: ReturnType<typeof vi.fn>
  readonly setDisplaySize: ReturnType<typeof vi.fn>
  readonly setDepth: ReturnType<typeof vi.fn>
  readonly destroy: ReturnType<typeof vi.fn>
  destroyed: boolean
}

function createSceneMock() {
  const images: ImageMock[] = []
  const texture = { setFilter: vi.fn() }
  const scene = {
    add: {
      image: vi.fn((x: number, y: number, key: string, frame: number) => {
        const image: ImageMock = {
          x,
          y,
          texture: key,
          frame,
          setFrame: vi.fn((next: number) => {
            image.frame = next
            return image
          }),
          setDisplaySize: vi.fn(() => image),
          setDepth: vi.fn(() => image),
          destroy: vi.fn(() => {
            image.destroyed = true
          }),
          destroyed: false,
        }
        images.push(image)
        return image
      }),
    },
    textures: {
      exists: vi.fn(() => true),
      get: vi.fn(() => texture),
    },
    time: { now: 0 },
  }

  return {
    scene: scene as unknown as Phaser.Scene,
    sceneMock: scene,
    images,
    texture,
  }
}

function state(tiles: Tile[][]): GameState {
  return {
    map: {
      width: tiles[0]?.length ?? 0,
      height: tiles.length,
      tiles,
      spawnPoints: [],
    },
    players: [],
    bombs: [],
    explosions: [],
    status: 'playing',
  }
}

describe('MapRenderer', () => {
  it('reads the grid as tiles[y][x] and centres one image per cell', () => {
    const { scene, images } = createSceneMock()
    const renderer = new MapRenderer(scene, { tileSize: 32 })

    renderer.render(
      state([
        [FLOOR, WALL],
        [SPAWN, WALL_DESTRUCTIBLE],
      ]),
    )

    expect(images.map(({ x, y }) => [x, y])).toEqual([
      [16, 16],
      [48, 16],
      [16, 48],
      [48, 48],
    ])
    for (const image of images) {
      expect(image.setDisplaySize).toHaveBeenCalledWith(32, 32)
    }
  })

  it('draws every official TileType with its frame of the tiles sheet, below the other renderers', () => {
    const { scene, images } = createSceneMock()
    const renderer = new MapRenderer(scene)
    const gameState = state([[FLOOR, WALL, WALL_DESTRUCTIBLE, SPAWN]])

    renderer.render(gameState)

    expect(images.map(({ texture }) => texture)).toEqual(Array(4).fill(MAP_TILES_TEXTURE_KEY))
    expect(images.map(({ frame }) => frame)).toEqual(
      [0, 1, 2, 3].map((x) => mapTileFrame(gameState.map, { x, y: 0 })),
    )
    expect(MAP_TILE_FRAMES.floor).toContain(images[0].frame)
    expect(MAP_TILE_FRAMES.wallFront).toContain(images[1].frame)
    expect(images[2].frame).toBe(MAP_TILE_FRAMES.crate)
    expect(images[3].frame).toBe(MAP_TILE_FRAMES.spawn[0])
    for (const image of images) {
      expect(image.setDisplaySize).toHaveBeenCalledWith(64, 64)
      expect(image.setDepth).toHaveBeenCalledWith(0)
    }
  })

  it('honours the texture key and depth options', () => {
    const { scene, sceneMock, images } = createSceneMock()
    const renderer = new MapRenderer(scene, { textureKey: 'other-tiles', depth: -1 })

    renderer.render(state([[FLOOR]]))

    expect(images[0].texture).toBe('other-tiles')
    expect(images[0].setDepth).toHaveBeenCalledWith(-1)
    expect(sceneMock.textures.get).toHaveBeenCalledWith('other-tiles')
  })

  it('keeps the sheet crisp once scaled, setting the filter once on the first draw', () => {
    const { scene, sceneMock, texture } = createSceneMock()
    const renderer = new MapRenderer(scene)

    expect(sceneMock.textures.get).not.toHaveBeenCalled()
    renderer.render(state([[FLOOR, WALL]]))
    renderer.render(state([[FLOOR, WALL]]))

    expect(texture.setFilter).toHaveBeenCalledExactlyOnceWith(NEAREST_FILTER)
  })

  it('reuses its images between render calls', () => {
    const { scene, sceneMock, images } = createSceneMock()
    const renderer = new MapRenderer(scene)
    const gameState = state([[FLOOR, WALL]])

    renderer.render(gameState)
    renderer.render(structuredClone(gameState))

    expect(sceneMock.add.image).toHaveBeenCalledTimes(2)
    for (const image of images) {
      expect(image.destroy).not.toHaveBeenCalled()
      expect(image.setFrame).not.toHaveBeenCalled()
    }
  })

  it('switches a broken crate to floor on the same image, and lifts its shadow from the floor below', () => {
    const { scene, images } = createSceneMock()
    const renderer = new MapRenderer(scene)

    renderer.render(state([[WALL_DESTRUCTIBLE], [FLOOR]]))
    expect(images[1].frame).toBe(MAP_TILE_FRAMES.floorShadowed)

    const next = state([[FLOOR], [FLOOR]])
    renderer.render(next)
    renderer.render(structuredClone(next))

    // Les deux cases gardent leur image ; la troisième est le bris joué par-dessus.
    const [crateTile, floorTile] = images
    expect(crateTile.setFrame).toHaveBeenCalledExactlyOnceWith(mapTileFrame(next.map, { x: 0, y: 0 }))
    expect(MAP_TILE_FRAMES.floor).toContain(crateTile.frame)
    expect(floorTile.setFrame).toHaveBeenCalledExactlyOnceWith(mapTileFrame(next.map, { x: 0, y: 1 }))
    expect(MAP_TILE_FRAMES.floor).toContain(floorTile.frame)
    for (const image of [crateTile, floorTile]) expect(image.destroy).not.toHaveBeenCalled()
  })

  it('plays the four crate-breaking frames over a crate that turns to floor, then removes them', () => {
    const { scene, sceneMock, images } = createSceneMock()
    const renderer = new MapRenderer(scene, { tileSize: 32 })

    renderer.render(state([[FLOOR, WALL_DESTRUCTIBLE]]))
    expect(images).toHaveLength(2)

    sceneMock.time.now = 1000
    renderer.render(state([[FLOOR, FLOOR]]))
    expect(images).toHaveLength(3)
    const breaking = images[2]
    expect([breaking.x, breaking.y]).toEqual([48, 16])
    expect(breaking.texture).toBe(MAP_TILES_TEXTURE_KEY)
    expect(breaking.frame).toBe(MAP_TILE_FRAMES.crateBreaking[0])
    expect(breaking.setDisplaySize).toHaveBeenCalledWith(32, 32)
    // Par-dessus la carte (0), sous la poussière (3) et les bonus (4).
    expect(breaking.setDepth).toHaveBeenCalledWith(1)

    const frames: number[] = []
    for (let step = 0; step < 4; step += 1) {
      sceneMock.time.now = 1000 + step * CRATE_BREAKING_STEP_MS
      renderer.render(state([[FLOOR, FLOOR]]))
      frames.push(breaking.frame)
    }
    expect(frames).toEqual([...MAP_TILE_FRAMES.crateBreaking])
    expect(breaking.destroyed).toBe(false)

    sceneMock.time.now = 1000 + 4 * CRATE_BREAKING_STEP_MS
    renderer.render(state([[FLOOR, FLOOR]]))
    expect(breaking.destroy).toHaveBeenCalledOnce()
    renderer.render(state([[FLOOR, FLOOR]]))
    expect(breaking.destroy).toHaveBeenCalledOnce()
    expect(images).toHaveLength(3)
  })

  it('does not break anything on the first draw or for other tile changes', () => {
    const { scene, images } = createSceneMock()
    const renderer = new MapRenderer(scene)

    renderer.render(state([[FLOOR, WALL_DESTRUCTIBLE, WALL]]))
    renderer.render(state([[WALL_DESTRUCTIBLE, SPAWN, FLOOR]]))
    renderer.render(state([[SPAWN, SPAWN, FLOOR]]))

    expect(images).toHaveLength(3)
  })

  it('cleans up a crate break still playing on destroy() or when its cell leaves the map', () => {
    const shrink = createSceneMock()
    const shrinking = new MapRenderer(shrink.scene)
    shrinking.render(state([[FLOOR, WALL_DESTRUCTIBLE]]))
    shrinking.render(state([[FLOOR, FLOOR]]))
    const breakingOnShrink = shrink.images[2]
    shrinking.render(state([[FLOOR]]))
    expect(breakingOnShrink.destroy).toHaveBeenCalledOnce()

    const { scene, images } = createSceneMock()
    const renderer = new MapRenderer(scene)
    renderer.render(state([[WALL_DESTRUCTIBLE]]))
    renderer.render(state([[FLOOR]]))
    const breaking = images[1]
    renderer.destroy()
    renderer.destroy()
    expect(breaking.destroy).toHaveBeenCalledOnce()
  })

  it('makes spawn points glow by alternating their two frames with the scene time', () => {
    const { scene, sceneMock, images } = createSceneMock()
    const renderer = new MapRenderer(scene)
    const gameState = state([[SPAWN, FLOOR]])

    renderer.render(gameState)
    expect(images[0].frame).toBe(MAP_TILE_FRAMES.spawn[0])

    sceneMock.time.now = SPAWN_GLOW_FRAME_MS
    renderer.render(gameState)
    expect(images[0].frame).toBe(MAP_TILE_FRAMES.spawn[1])

    sceneMock.time.now = 2 * SPAWN_GLOW_FRAME_MS
    renderer.render(gameState)
    expect(images[0].frame).toBe(MAP_TILE_FRAMES.spawn[0])

    expect(images).toHaveLength(2)
    expect(images[1].setFrame).not.toHaveBeenCalled()
  })

  it('destroys the images that fall outside new map dimensions and skips missing cells', () => {
    const { scene, images } = createSceneMock()
    const renderer = new MapRenderer(scene, { tileSize: 32 })

    renderer.render(
      state([
        [FLOOR, WALL],
        [SPAWN, WALL_DESTRUCTIBLE],
      ]),
    )
    const [kept, ...removed] = images
    renderer.render(state([[FLOOR]]))

    expect(kept.destroy).not.toHaveBeenCalled()
    for (const image of removed) expect(image.destroy).toHaveBeenCalledOnce()

    const ragged = state([[FLOOR, WALL], [SPAWN]])
    renderer.render(ragged)
    expect(images.slice(4).map(({ x, y }) => [x, y])).toEqual([
      [48, 16],
      [16, 48],
    ])
  })

  it('destroy removes every image and clears internal references', () => {
    const { scene, sceneMock, images, texture } = createSceneMock()
    const renderer = new MapRenderer(scene)
    const gameState = state([[FLOOR, WALL]])

    renderer.render(gameState)
    const initialImages = [...images]
    renderer.destroy()
    renderer.destroy()
    renderer.render(gameState)

    for (const image of initialImages) expect(image.destroy).toHaveBeenCalledOnce()
    expect(sceneMock.add.image).toHaveBeenCalledTimes(4)
    expect(texture.setFilter).toHaveBeenCalledTimes(2)
  })

  it('never mutates the GameState or GameMap it renders', () => {
    const { scene } = createSceneMock()
    const renderer = new MapRenderer(scene)
    const gameState = state([
      [SPAWN, FLOOR],
      [WALL, WALL_DESTRUCTIBLE],
    ])
    gameState.map.spawnPoints.push({ x: 0, y: 0 })
    const snapshot = structuredClone(gameState)

    gameState.map.tiles.forEach(Object.freeze)
    Object.freeze(gameState.map.tiles)
    Object.freeze(gameState.map.spawnPoints)
    Object.freeze(gameState.map)
    Object.freeze(gameState.players)
    Object.freeze(gameState.bombs)
    Object.freeze(gameState.explosions)
    Object.freeze(gameState)

    expect(() => renderer.render(gameState)).not.toThrow()
    expect(gameState).toEqual(snapshot)
  })
})
