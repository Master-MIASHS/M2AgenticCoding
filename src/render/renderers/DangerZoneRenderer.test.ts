import type Phaser from 'phaser'
import { describe, expect, it, vi } from 'vitest'
import type { Bomb } from '../../../types/Bomb'
import type { GameState } from '../../../types/GameState'
import { TileType } from '../../../types/Map'
import { computeBlastZone } from '../../objects/explosion'
import { DANGER_ZONE_COLOR, DangerZoneRenderer } from './DangerZoneRenderer'

const { FLOOR, WALL, WALL_DESTRUCTIBLE } = TileType
const TILE_SIZE = 64

interface RectangleMock {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
  readonly fillColor: number
  alpha: number
  readonly setDepth: ReturnType<typeof vi.fn>
  readonly setAlpha: ReturnType<typeof vi.fn>
  readonly destroy: ReturnType<typeof vi.fn>
}

function createSceneMock() {
  const rectangles: RectangleMock[] = []
  const scene = {
    add: {
      rectangle: vi.fn((x: number, y: number, width: number, height: number, fillColor: number, alpha = 1) => {
        const rectangle: RectangleMock = {
          x,
          y,
          width,
          height,
          fillColor,
          alpha,
          setDepth: vi.fn(() => rectangle),
          setAlpha: vi.fn((next: number) => {
            rectangle.alpha = next
            return rectangle
          }),
          destroy: vi.fn(),
        }
        rectangles.push(rectangle)
        return rectangle
      }),
    },
    time: { now: 0 },
  }
  return { scene: scene as unknown as Phaser.Scene, sceneMock: scene, rectangles }
}

/** Couloir de 5 × 3 : un mur en (3,1), une caisse en (1,2). */
const map = {
  width: 5,
  height: 3,
  tiles: [
    [FLOOR, FLOOR, FLOOR, FLOOR, FLOOR],
    [FLOOR, FLOOR, FLOOR, WALL, FLOOR],
    [FLOOR, WALL_DESTRUCTIBLE, FLOOR, FLOOR, FLOOR],
  ],
  spawnPoints: [],
}

function bomb(overrides: Partial<Bomb> = {}): Bomb {
  return { id: 'b1', ownerId: 'p1', position: { x: 1, y: 1 }, range: 2, timer: 1, ...overrides }
}

function state(...bombs: Bomb[]): GameState {
  return { map, players: [], bombs, explosions: [], status: 'playing' }
}

function live(rectangles: readonly RectangleMock[]): RectangleMock[] {
  return rectangles.filter((rectangle) => rectangle.destroy.mock.calls.length === 0)
}

function cellsOf(rectangles: readonly RectangleMock[]): string[] {
  return rectangles.map(({ x, y }) => `${(x / TILE_SIZE - 0.5).toString()},${(y / TILE_SIZE - 0.5).toString()}`).sort()
}

describe('DangerZoneRenderer', () => {
  it('lights up the blast zone of computeBlastZone for a bomb on its last tick', () => {
    const { scene, rectangles } = createSceneMock()
    const renderer = new DangerZoneRenderer(scene)
    const lastTick = bomb()

    renderer.render(state(lastTick))

    const expected = computeBlastZone(map, lastTick).cells.map(({ x, y }) => `${x.toString()},${y.toString()}`).sort()
    expect(cellsOf(rectangles)).toEqual(expected)
    for (const rectangle of rectangles) {
      expect(rectangle.width).toBe(TILE_SIZE)
      expect(rectangle.height).toBe(TILE_SIZE)
      expect(rectangle.fillColor).toBe(DANGER_ZONE_COLOR)
      // Entre la carte (0) et les bonus (4).
      const depth = rectangle.setDepth.mock.calls[0][0] as number
      expect(depth).toBeGreaterThan(0)
      expect(depth).toBeLessThan(4)
    }
  })

  it('ignores bombs that are not on their last tick', () => {
    const { scene, rectangles } = createSceneMock()
    const renderer = new DangerZoneRenderer(scene)

    renderer.render(state(bomb({ timer: 2 }), bomb({ id: 'b2', timer: 3, position: { x: 4, y: 0 } })))

    expect(rectangles).toHaveLength(0)
  })

  it('draws a cell shared by two bombs only once', () => {
    const { scene, rectangles } = createSceneMock()
    const renderer = new DangerZoneRenderer(scene)
    const a = bomb({ range: 1 })
    const b = bomb({ id: 'b2', range: 1, position: { x: 2, y: 1 } })

    renderer.render(state(a, b))

    const cells = cellsOf(rectangles)
    expect(new Set(cells).size).toBe(cells.length)
    expect(cells).toContain('1,1')
    expect(cells).toContain('2,1')
  })

  it('pulses the overlay with the scene time, translucent all along', () => {
    const { scene, sceneMock, rectangles } = createSceneMock()
    const renderer = new DangerZoneRenderer(scene)
    const alphas = new Set<number>()

    for (let now = 0; now < 1000; now += 20) {
      sceneMock.time.now = now
      renderer.render(state(bomb()))
      alphas.add(Math.round(rectangles[0].alpha * 100))
    }

    expect(alphas.size).toBeGreaterThan(3)
    expect(Math.max(...alphas)).toBeLessThan(100)
    expect(Math.min(...alphas)).toBeGreaterThan(0)
    expect(live(rectangles)).toHaveLength(rectangles.length)
  })

  it('reuses its overlays and removes them when the bomb leaves the state', () => {
    const { scene, sceneMock, rectangles } = createSceneMock()
    const renderer = new DangerZoneRenderer(scene)

    renderer.render(state(bomb()))
    const count = rectangles.length
    renderer.render(state(bomb()))
    expect(sceneMock.add.rectangle).toHaveBeenCalledTimes(count)

    renderer.render(state())
    expect(live(rectangles)).toHaveLength(0)
    for (const rectangle of rectangles) expect(rectangle.destroy).toHaveBeenCalledOnce()
  })

  it('destroys every overlay on destroy(), idempotently', () => {
    const { scene, rectangles } = createSceneMock()
    const renderer = new DangerZoneRenderer(scene)

    renderer.render(state(bomb()))
    renderer.destroy()
    renderer.destroy()

    for (const rectangle of rectangles) expect(rectangle.destroy).toHaveBeenCalledOnce()
  })

  it('never mutates the state it reads', () => {
    const { scene } = createSceneMock()
    const renderer = new DangerZoneRenderer(scene)
    const gameState = state(bomb())
    const snapshot = structuredClone(gameState)
    Object.freeze(gameState.bombs)
    Object.freeze(gameState)

    expect(() => renderer.render(gameState)).not.toThrow()
    expect(gameState).toEqual(snapshot)
  })
})
