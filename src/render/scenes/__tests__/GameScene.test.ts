import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { GameState } from '../../../../types/GameState'
import { TileType } from '../../../../types/Map'
import { createInitialState } from '../../../core/state'
import { MAP_TILE_STYLES } from '../../renderers/MapRenderer'
import { GameScene } from '../GameScene'

// Seuls Phaser et les renderers hors carte sont simulés : ce test exerce le
// branchement de GameScene au vrai MapRenderer et aux contrats officiels.
const phaser = vi.hoisted(() => {
  class Rectangle {
    depth = 0
    readonly destroy = vi.fn()
    readonly setFillStyle = vi.fn((color: number) => {
      this.fillColor = color
      return this
    })
    readonly setStrokeStyle = vi.fn(() => this)
    readonly setDepth = vi.fn((depth: number) => {
      this.depth = depth
      return this
    })

    constructor(
      readonly x: number,
      readonly y: number,
      readonly width: number,
      readonly height: number,
      public fillColor: number,
    ) {}
  }

  class Scene {
    readonly rectangles: Rectangle[] = []
    readonly listeners = new Map<string, () => void>()
    readonly add = {
      rectangle: vi.fn((x: number, y: number, width: number, height: number, color: number) => {
        const rectangle = new Rectangle(x, y, width, height, color)
        this.rectangles.push(rectangle)
        return rectangle
      }),
    }
    readonly events = {
      once: vi.fn((event: string, listener: () => void, context: unknown) => {
        this.listeners.set(event, () => listener.call(context))
      }),
      emit: (event: string) => {
        const listener = this.listeners.get(event)
        this.listeners.delete(event)
        listener?.()
      },
    }
  }

  return { Scene }
})

const otherRenderers = vi.hoisted(() => ({
  player: { render: vi.fn(), destroy: vi.fn() },
  bomb: { render: vi.fn(), destroy: vi.fn() },
  explosion: { render: vi.fn(), destroy: vi.fn() },
  item: { render: vi.fn(), destroy: vi.fn() },
}))

vi.mock('phaser', () => ({
  default: { Scene: phaser.Scene, Scenes: { Events: { SHUTDOWN: 'shutdown' } } },
}))
vi.mock('../../renderers/PlayerRenderer', () => ({
  PLAYER_ASSET_PATH: '/assets/player-character.png',
  PLAYER_TEXTURE_KEY: 'player-character',
  PlayerRenderer: class {
    render = otherRenderers.player.render
    destroy = otherRenderers.player.destroy
  },
}))
vi.mock('../../renderers/BombRenderer', () => ({
  preloadBombTexture: vi.fn(),
  BombRenderer: class {
    render = otherRenderers.bomb.render
    destroy = otherRenderers.bomb.destroy
  },
}))
vi.mock('../../renderers/ExplosionRenderer', () => ({
  preloadExplosionTexture: vi.fn(),
  ExplosionRenderer: class {
    render = otherRenderers.explosion.render
    destroy = otherRenderers.explosion.destroy
  },
}))
// Le constructeur d'ItemRenderer utilise le cache de textures ; le simuler
// garde ce test centré sur le branchement de la carte et le cycle de vie.
vi.mock('../../renderers/ItemRenderer', () => ({
  preloadItemTexture: vi.fn(),
  ItemRenderer: class {
    render = otherRenderers.item.render
    destroy = otherRenderers.item.destroy
  },
}))
// L'EnemyRenderer (#221) lit lui aussi le cache de textures : le simuler évite
// que ces tests dépendent de l'ordre de fusion des deux PR.
vi.mock('../../renderers/EnemyRenderer', () => ({
  preloadEnemyTexture: vi.fn(),
  EnemyRenderer: class {
    render = vi.fn()
    destroy = vi.fn()
  },
}))

function makeState(): GameState {
  return createInitialState({
    width: 2,
    height: 2,
    tiles: [
      [TileType.FLOOR, TileType.WALL],
      [TileType.SPAWN, TileType.WALL_DESTRUCTIBLE],
    ],
    spawnPoints: [{ x: 0, y: 1 }],
  }, [])
}

function createScene() {
  const scene = new GameScene()
  const runtime = scene as unknown as InstanceType<typeof phaser.Scene>
  scene.create()
  return { scene, runtime }
}

describe('GameScene map integration', () => {
  beforeEach(() => vi.clearAllMocks())

  it('waits for a state, then draws every tile below the other renderers', () => {
    const { scene, runtime } = createScene()
    scene.update()
    expect(runtime.rectangles).toHaveLength(0)

    const state = makeState()
    scene.setGameState(state)
    scene.update()

    const baseTiles = runtime.rectangles.filter(({ width, height }) => width === 64 && height === 64)
    expect(baseTiles.map(({ x, y, fillColor, depth }) => ({ x, y, fillColor, depth }))).toEqual([
      { x: 32, y: 32, fillColor: MAP_TILE_STYLES.FLOOR.fillColor, depth: 0 },
      { x: 96, y: 32, fillColor: MAP_TILE_STYLES.WALL.fillColor, depth: 0 },
      { x: 32, y: 96, fillColor: MAP_TILE_STYLES.SPAWN.fillColor, depth: 0 },
      { x: 96, y: 96, fillColor: MAP_TILE_STYLES.WALL_DESTRUCTIBLE.fillColor, depth: 0 },
    ])
    for (const renderer of Object.values(otherRenderers)) {
      expect(renderer.render).toHaveBeenLastCalledWith(state)
    }
  })

  it('renders a new map state without recreating unchanged tiles or mutating either state', () => {
    const { scene, runtime } = createScene()
    const state = makeState()
    const snapshot = structuredClone(state)
    scene.setGameState(state)
    scene.update()
    const rectangles = [...runtime.rectangles]
    scene.update()
    expect(runtime.rectangles).toEqual(rectangles)

    const next = structuredClone(state)
    next.map.tiles[1][1] = TileType.FLOOR
    const nextSnapshot = structuredClone(next)
    const wall = rectangles.find(({ x, y, width }) => x === 96 && y === 96 && width === 64)!
    scene.setGameState(next)
    scene.update()

    expect(wall.fillColor).toBe(MAP_TILE_STYLES.FLOOR.fillColor)
    expect(wall.destroy).not.toHaveBeenCalled()
    expect(state).toEqual(snapshot)
    expect(next).toEqual(nextSnapshot)
  })

  it('cleans up map and other renderers on shutdown and starts again without stale state', () => {
    const { scene, runtime } = createScene()
    scene.setGameState(makeState())
    scene.update()
    const rectangles = [...runtime.rectangles]

    runtime.events.emit('shutdown')
    for (const rectangle of rectangles) expect(rectangle.destroy).toHaveBeenCalledOnce()
    for (const renderer of Object.values(otherRenderers)) expect(renderer.destroy).toHaveBeenCalledOnce()

    scene.create()
    scene.update()
    expect(runtime.rectangles).toHaveLength(rectangles.length)
    scene.setGameState(makeState())
    scene.update()
    expect(runtime.rectangles).toHaveLength(rectangles.length * 2)
  })

  it('still forwards transient explosions immediately when receiving a state', () => {
    const { scene, runtime } = createScene()
    const state = makeState()
    state.explosions.push({ id: 'e1', position: { x: 1, y: 1 }, range: 1 })

    scene.setGameState(state)

    expect(otherRenderers.explosion.render).toHaveBeenCalledExactlyOnceWith(state)
    expect(runtime.rectangles).toHaveLength(0)
  })
})
