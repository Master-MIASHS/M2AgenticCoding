import type Phaser from 'phaser'
import { describe, expect, it, vi } from 'vitest'
import type { GameState } from '../../../types/GameState'
import { TileType, type Tile } from '../../../types/Map'
import type { Position } from '../../../types/Position'
import { DANGER_ZONE_COLOR } from './DangerZoneRenderer'
import { DUST_TEXTURE_KEY } from './dustEffect'
import { MAP_TILES_TEXTURE_KEY, mapTileFrame } from './mapTiles'
import {
  SUDDEN_DEATH_FALL_MS,
  SUDDEN_DEATH_SHAKE,
  SUDDEN_DEATH_WARNING_COLOR,
  SuddenDeathRenderer,
} from './SuddenDeathRenderer'

const { FLOOR, WALL } = TileType
const TILE_SIZE = 64

interface ShapeMock {
  readonly kind: 'rectangle' | 'ellipse'
  readonly x: number
  readonly y: number
  readonly fillColor: number
  alpha: number
  scale: number
  readonly setDepth: ReturnType<typeof vi.fn>
  readonly setAlpha: ReturnType<typeof vi.fn>
  readonly setScale: ReturnType<typeof vi.fn>
  readonly destroy: ReturnType<typeof vi.fn>
}

interface ImageMock {
  readonly x: number
  y: number
  readonly texture: string
  readonly frame: number | undefined
  alpha: number
  readonly setDepth: ReturnType<typeof vi.fn>
  readonly setDisplaySize: ReturnType<typeof vi.fn>
  readonly setY: ReturnType<typeof vi.fn>
  readonly setAlpha: ReturnType<typeof vi.fn>
  readonly setTint: ReturnType<typeof vi.fn>
  readonly setScale: ReturnType<typeof vi.fn>
  readonly destroy: ReturnType<typeof vi.fn>
}

function createSceneMock() {
  const shapes: ShapeMock[] = []
  const images: ImageMock[] = []
  const textures = new Set<string>()
  const shape = (kind: ShapeMock['kind']) =>
    vi.fn((x: number, y: number, _width: number, _height: number, fillColor: number) => {
      const created: ShapeMock = {
        kind,
        x,
        y,
        fillColor,
        alpha: 1,
        scale: 1,
        setDepth: vi.fn(() => created),
        setAlpha: vi.fn((alpha: number) => {
          created.alpha = alpha
          return created
        }),
        setScale: vi.fn((scale: number) => {
          created.scale = scale
          return created
        }),
        destroy: vi.fn(),
      }
      shapes.push(created)
      return created
    })
  const scene = {
    add: {
      rectangle: shape('rectangle'),
      ellipse: shape('ellipse'),
      image: vi.fn((x: number, y: number, texture: string, frame?: number) => {
        const image: ImageMock = {
          x,
          y,
          texture,
          frame,
          alpha: 1,
          setDepth: vi.fn(() => image),
          setDisplaySize: vi.fn(() => image),
          setY: vi.fn((next: number) => {
            image.y = next
            return image
          }),
          setAlpha: vi.fn((alpha: number) => {
            image.alpha = alpha
            return image
          }),
          setTint: vi.fn(() => image),
          setScale: vi.fn(() => image),
          destroy: vi.fn(),
        }
        images.push(image)
        return image
      }),
    },
    textures: {
      exists: vi.fn((key: string) => textures.has(key)),
      createCanvas: vi.fn((key: string) => {
        textures.add(key)
        const gradient = { addColorStop: vi.fn() }
        return { context: { createRadialGradient: vi.fn(() => gradient), fillRect: vi.fn() }, refresh: vi.fn() }
      }),
      get: vi.fn(() => ({ setFilter: vi.fn() })),
    },
    tweens: { add: vi.fn(), killTweensOf: vi.fn() },
    cameras: { main: { shake: vi.fn() } },
    time: { now: 0 },
  }
  return { scene: scene as unknown as Phaser.Scene, sceneMock: scene, shapes, images }
}

function state(warnings: Position[] | undefined, walls: Position[] = []): GameState {
  const tiles: Tile[][] = Array.from({ length: 3 }, () => Array.from({ length: 4 }, (): Tile => FLOOR))
  for (const { x, y } of walls) tiles[y][x] = WALL
  return {
    map: { width: 4, height: 3, tiles, spawnPoints: [] },
    players: [],
    bombs: [],
    explosions: [],
    status: 'playing',
    ...(warnings ? { dangerWarnings: warnings } : {}),
  }
}

const live = <T extends { destroy: ReturnType<typeof vi.fn> }>(objects: readonly T[]): T[] =>
  objects.filter((object) => object.destroy.mock.calls.length === 0)

const center = (coordinate: number) => (coordinate + 0.5) * TILE_SIZE

describe('SuddenDeathRenderer warnings', () => {
  it('draws nothing without dangerWarnings, or with an empty list', () => {
    const { scene, shapes, images } = createSceneMock()
    const renderer = new SuddenDeathRenderer(scene)

    renderer.render(state(undefined))
    renderer.render(state([]))

    expect(shapes).toHaveLength(0)
    expect(images).toHaveLength(0)
  })

  it('marks each announced cell with an orange hatch and the shadow of the falling block', () => {
    const { scene, shapes } = createSceneMock()
    const renderer = new SuddenDeathRenderer(scene)

    renderer.render(state([{ x: 1, y: 0 }, { x: 2, y: 2 }]))

    const rectangles = shapes.filter(({ kind }) => kind === 'rectangle')
    const shadows = shapes.filter(({ kind }) => kind === 'ellipse')
    expect(rectangles.map(({ x, y }) => [x, y])).toEqual([
      [center(1), center(0)],
      [center(2), center(2)],
    ])
    expect(shadows.map(({ x, y }) => [x, y])).toEqual(rectangles.map(({ x, y }) => [x, y]))
    for (const rectangle of rectangles) {
      expect(rectangle.fillColor).toBe(SUDDEN_DEATH_WARNING_COLOR)
      expect(rectangle.fillColor).not.toBe(DANGER_ZONE_COLOR)
    }
  })

  it('reuses the marks while the warning lasts, then removes them when it is gone', () => {
    const { scene, shapes } = createSceneMock()
    const renderer = new SuddenDeathRenderer(scene)

    renderer.render(state([{ x: 1, y: 0 }]))
    renderer.render(state([{ x: 1, y: 0 }]))
    expect(shapes).toHaveLength(2)

    renderer.render(state([]))
    expect(live(shapes)).toHaveLength(0)
  })

  it('intensifies the mark and grows the shadow as the fall comes closer', () => {
    const { scene, sceneMock, shapes } = createSceneMock()
    const renderer = new SuddenDeathRenderer(scene)
    const warned = state([{ x: 1, y: 1 }])

    renderer.render(warned)
    const [rectangle, shadow] = shapes
    const early = { alpha: rectangle.alpha, scale: shadow.scale }
    // Même phase de clignotement, plus tard.
    sceneMock.time.now = 2000
    renderer.render(warned)

    expect(rectangle.alpha).toBeGreaterThan(early.alpha)
    expect(shadow.scale).toBeGreaterThan(early.scale)
  })
})

describe('SuddenDeathRenderer fall', () => {
  it('drops the block from half a tile above when an announced cell becomes a wall', () => {
    const { scene, sceneMock, images } = createSceneMock()
    const renderer = new SuddenDeathRenderer(scene)
    renderer.render(state([{ x: 1, y: 1 }]))

    sceneMock.time.now = 1000
    const walled = state([], [{ x: 1, y: 1 }])
    renderer.render(walled)

    expect(images).toHaveLength(1)
    const [block] = images
    expect(block.texture).toBe(MAP_TILES_TEXTURE_KEY)
    expect(block.frame).toBe(mapTileFrame(walled.map, { x: 1, y: 1 }))
    expect(block.x).toBe(center(1))
    expect(block.y).toBe(center(1) - TILE_SIZE / 2)

    sceneMock.time.now = 1000 + SUDDEN_DEATH_FALL_MS / 2
    renderer.render(walled)
    expect(block.y).toBeGreaterThan(center(1) - TILE_SIZE / 2)
    expect(block.y).toBeLessThan(center(1))
    expect(sceneMock.cameras.main.shake).not.toHaveBeenCalled()
  })

  it('lands with dust and a light camera shake, once', () => {
    const { scene, sceneMock, images } = createSceneMock()
    const renderer = new SuddenDeathRenderer(scene)
    renderer.render(state([{ x: 1, y: 1 }]))
    const walled = state([], [{ x: 1, y: 1 }])
    renderer.render(walled)

    sceneMock.time.now = SUDDEN_DEATH_FALL_MS
    renderer.render(walled)
    renderer.render(walled)

    const [block, ...dust] = images
    expect(block.destroy).toHaveBeenCalledOnce()
    expect(dust.length).toBeGreaterThan(0)
    expect(dust.every(({ texture }) => texture === DUST_TEXTURE_KEY)).toBe(true)
    expect(sceneMock.cameras.main.shake).toHaveBeenCalledExactlyOnceWith(
      SUDDEN_DEATH_SHAKE.durationMs,
      SUDDEN_DEATH_SHAKE.intensity,
    )
  })

  it('does not drop walls that were never announced, nor replay a fall', () => {
    const { scene, images } = createSceneMock()
    const renderer = new SuddenDeathRenderer(scene)

    renderer.render(state([], [{ x: 0, y: 0 }]))
    renderer.render(state([{ x: 1, y: 1 }], [{ x: 0, y: 0 }]))
    renderer.render(state([], [{ x: 0, y: 0 }, { x: 1, y: 1 }]))
    renderer.render(state([], [{ x: 0, y: 0 }, { x: 1, y: 1 }]))

    expect(images).toHaveLength(1)
    expect(images[0].x).toBe(center(1))
  })

  it('forgets an announced cell whose warning is withdrawn without a wall', () => {
    const { scene, images } = createSceneMock()
    const renderer = new SuddenDeathRenderer(scene)

    renderer.render(state([{ x: 1, y: 1 }]))
    renderer.render(state([]))
    renderer.render(state([], [{ x: 1, y: 1 }]))

    expect(images).toHaveLength(0)
  })

  it('can skip the camera shake', () => {
    const { scene, sceneMock } = createSceneMock()
    const renderer = new SuddenDeathRenderer(scene, { cameraShake: false })
    renderer.render(state([{ x: 1, y: 1 }]))
    renderer.render(state([], [{ x: 1, y: 1 }]))
    sceneMock.time.now = SUDDEN_DEATH_FALL_MS
    renderer.render(state([], [{ x: 1, y: 1 }]))

    expect(sceneMock.cameras.main.shake).not.toHaveBeenCalled()
  })

  it('follows the injected render clock', () => {
    const { scene, sceneMock, images } = createSceneMock()
    let clock = 0
    const renderer = new SuddenDeathRenderer(scene, { now: () => clock })
    renderer.render(state([{ x: 1, y: 1 }]))
    renderer.render(state([], [{ x: 1, y: 1 }]))

    sceneMock.time.now = 10_000
    renderer.render(state([], [{ x: 1, y: 1 }]))
    expect(images[0].destroy).not.toHaveBeenCalled()

    clock = SUDDEN_DEATH_FALL_MS
    renderer.render(state([], [{ x: 1, y: 1 }]))
    expect(images[0].destroy).toHaveBeenCalledOnce()
  })
})

describe('SuddenDeathRenderer destroy', () => {
  it('destroys marks, falling blocks and dust', () => {
    const { scene, sceneMock, shapes, images } = createSceneMock()
    const renderer = new SuddenDeathRenderer(scene)
    renderer.render(state([{ x: 1, y: 1 }, { x: 2, y: 2 }]))
    renderer.render(state([{ x: 2, y: 2 }], [{ x: 1, y: 1 }]))
    sceneMock.time.now = SUDDEN_DEATH_FALL_MS
    renderer.render(state([{ x: 2, y: 2 }, { x: 3, y: 0 }], [{ x: 1, y: 1 }]))
    renderer.render(state([{ x: 3, y: 0 }], [{ x: 1, y: 1 }, { x: 2, y: 2 }]))

    renderer.destroy()
    renderer.destroy()

    expect(live(shapes)).toHaveLength(0)
    expect(live(images)).toHaveLength(0)
    for (const object of [...shapes, ...images]) expect(object.destroy).toHaveBeenCalledOnce()
  })
})
