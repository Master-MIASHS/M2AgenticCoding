import type Phaser from 'phaser'
import { describe, expect, it, vi } from 'vitest'
import type { GameState } from '../../../types/GameState'
import { TileType, type Tile } from '../../../types/Map'
import { MAP_TILE_STYLES, MapRenderer } from './MapRenderer'

interface RectangleMock {
  x: number
  y: number
  width: number
  height: number
  setFillStyle: ReturnType<typeof vi.fn>
  setStrokeStyle: ReturnType<typeof vi.fn>
  setDepth: ReturnType<typeof vi.fn>
  destroy: ReturnType<typeof vi.fn>
}

function createRectangleMock(
  x: number,
  y: number,
  width: number,
  height: number,
): RectangleMock {
  const rectangle = {
    x,
    y,
    width,
    height,
    setFillStyle: vi.fn(),
    setStrokeStyle: vi.fn(),
    setDepth: vi.fn(),
    destroy: vi.fn(),
  } as RectangleMock

  rectangle.setFillStyle.mockReturnValue(rectangle)
  rectangle.setStrokeStyle.mockReturnValue(rectangle)
  rectangle.setDepth.mockReturnValue(rectangle)

  return rectangle
}

function createSceneMock() {
  const rectangles: RectangleMock[] = []
  const scene = {
    add: {
      rectangle: vi.fn(
        (
          ...args: [
            x: number,
            y: number,
            width: number,
            height: number,
            fillColor?: number,
            fillAlpha?: number,
          ]
        ) => {
          const [x, y, width, height] = args
          const rectangle = createRectangleMock(x, y, width, height)
          rectangles.push(rectangle)
          return rectangle
        },
      ),
    },
  }

  return {
    scene: scene as unknown as Phaser.Scene,
    sceneMock: scene,
    rectangles,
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
  it('reads the grid as tiles[y][x] and positions every rectangle at its cell centre', () => {
    const { scene, sceneMock } = createSceneMock()
    const renderer = new MapRenderer(scene, { tileSize: 32 })

    renderer.render(
      state([
        [TileType.FLOOR, TileType.WALL],
        [TileType.SPAWN, TileType.WALL_DESTRUCTIBLE],
      ]),
    )

    const baseRectangles = sceneMock.add.rectangle.mock.calls.filter(
      (call) => call[2] === 32 && call[3] === 32,
    )

    expect(baseRectangles.map((call) => call.slice(0, 4))).toEqual([
      [16, 16, 32, 32],
      [48, 16, 32, 32],
      [16, 48, 32, 32],
      [48, 48, 32, 32],
    ])
  })

  it('uses an environmental style and decorative layers for every official TileType', () => {
    const { scene, sceneMock, rectangles } = createSceneMock()
    const renderer = new MapRenderer(scene)
    const tileTypes = [
      TileType.FLOOR,
      TileType.WALL,
      TileType.WALL_DESTRUCTIBLE,
      TileType.SPAWN,
    ]

    renderer.render(state([tileTypes]))

    const baseRectangles = sceneMock.add.rectangle.mock.calls.filter(
      (call) => call[2] === 64 && call[3] === 64,
    )

    tileTypes.forEach((tileType, index) => {
      const style = MAP_TILE_STYLES[tileType]
      const creationCall = baseRectangles[index]

      expect(creationCall[4]).toBe(style.fillColor)
      expect(creationCall[5]).toBe(style.fillAlpha)
      const baseRectangle = rectangles.find(
        (rectangle) =>
          rectangle.x === 32 + index * 64 &&
          rectangle.width === 64 &&
          rectangle.height === 64,
      )

      expect(baseRectangle?.setStrokeStyle).toHaveBeenCalledWith(
        style.strokeWidth,
        style.strokeColor,
        1,
      )
      expect(
        rectangles.filter(
          (rectangle) =>
            rectangle.x > index * 64 && rectangle.x < (index + 1) * 64,
        ).length,
      ).toBeGreaterThan(1)
    })
  })

  it('reuses existing Phaser rectangles between render calls', () => {
    const { scene, sceneMock, rectangles } = createSceneMock()
    const renderer = new MapRenderer(scene)
    const gameState = state([[TileType.FLOOR, TileType.WALL]])

    renderer.render(gameState)
    const createdRectangleCount = sceneMock.add.rectangle.mock.calls.length
    renderer.render(gameState)

    expect(sceneMock.add.rectangle).toHaveBeenCalledTimes(createdRectangleCount)
    rectangles.forEach((rectangle) => {
      expect(rectangle.destroy).not.toHaveBeenCalled()
      expect(rectangle.setFillStyle).not.toHaveBeenCalled()
    })
  })

  it('updates a destructible wall rectangle when the state changes it to floor', () => {
    const { scene, sceneMock, rectangles } = createSceneMock()
    const renderer = new MapRenderer(scene)

    renderer.render(state([[TileType.WALL_DESTRUCTIBLE]]))
    const destructibleDetails = rectangles.slice(1)
    renderer.render(state([[TileType.FLOOR]]))

    const floorStyle = MAP_TILE_STYLES[TileType.FLOOR]

    expect(
      sceneMock.add.rectangle.mock.calls.filter(
        (call) => call[2] === 64 && call[3] === 64,
      ),
    ).toHaveLength(1)
    expect(rectangles[0].setFillStyle).toHaveBeenCalledWith(
      floorStyle.fillColor,
      floorStyle.fillAlpha,
    )
    expect(rectangles[0].setStrokeStyle).toHaveBeenLastCalledWith(
      floorStyle.strokeWidth,
      floorStyle.strokeColor,
      1,
    )
    expect(rectangles[0].destroy).not.toHaveBeenCalled()
    destructibleDetails.forEach((detail) => {
      expect(detail.destroy).toHaveBeenCalledOnce()
    })
  })

  it('destroys rectangles that fall outside new map dimensions', () => {
    const { scene, rectangles } = createSceneMock()
    const renderer = new MapRenderer(scene, { tileSize: 32 })

    renderer.render(
      state([
        [TileType.FLOOR, TileType.WALL],
        [TileType.SPAWN, TileType.WALL_DESTRUCTIBLE],
      ]),
    )
    const secondTileStart = rectangles.findIndex(
      (rectangle) =>
        rectangle.x === 48 && rectangle.y === 16 && rectangle.width === 32,
    )
    const retainedTileRectangles = rectangles.slice(0, secondTileStart)
    const removedTileRectangles = rectangles.slice(secondTileStart)
    renderer.render(state([[TileType.FLOOR]]))

    retainedTileRectangles.forEach((rectangle) => {
      expect(rectangle.destroy).not.toHaveBeenCalled()
    })
    removedTileRectangles.forEach((rectangle) => {
      expect(rectangle.destroy).toHaveBeenCalledOnce()
    })
  })

  it('destroy removes every rectangle and clears internal references', () => {
    const { scene, sceneMock, rectangles } = createSceneMock()
    const renderer = new MapRenderer(scene)
    const gameState = state([[TileType.FLOOR, TileType.WALL]])

    renderer.render(gameState)
    const initialRectangles = [...rectangles]
    const initialRectangleCount = rectangles.length
    renderer.destroy()
    renderer.destroy()
    renderer.render(gameState)

    initialRectangles.forEach((rectangle) => {
      expect(rectangle.destroy).toHaveBeenCalledOnce()
    })
    expect(sceneMock.add.rectangle).toHaveBeenCalledTimes(
      initialRectangleCount * 2,
    )
  })

  it('never mutates the GameState or GameMap it renders', () => {
    const { scene } = createSceneMock()
    const renderer = new MapRenderer(scene)
    const gameState = state([
      [TileType.SPAWN, TileType.FLOOR],
      [TileType.WALL, TileType.WALL_DESTRUCTIBLE],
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
