import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { GameState } from '../../../../types/GameState'
import { TileType } from '../../../../types/Map'
import { createInitialState } from '../../../core/state'
import {
  MAP_TILE_FRAME_SIZE,
  MAP_TILES_ASSET_PATH,
  MAP_TILES_TEXTURE_KEY,
  mapTileFrame,
} from '../../renderers/mapTiles'
import { GameScene } from '../GameScene'

// Seuls Phaser et les renderers hors carte sont simulés : ce test exerce le
// branchement de GameScene au vrai MapRenderer et aux contrats officiels.
const phaser = vi.hoisted(() => {
  class Image {
    depth = 0
    readonly destroy = vi.fn()
    readonly setFrame = vi.fn((frame: number) => {
      this.frame = frame
      return this
    })
    readonly setDisplaySize = vi.fn(() => this)
    readonly setDepth = vi.fn((depth: number) => {
      this.depth = depth
      return this
    })

    constructor(
      readonly x: number,
      readonly y: number,
      readonly texture: string,
      public frame: number,
    ) {}
  }

  class Scene {
    readonly images: Image[] = []
    readonly listeners = new Map<string, () => void>()
    readonly add = {
      image: vi.fn((x: number, y: number, texture: string, frame: number) => {
        const image = new Image(x, y, texture, frame)
        this.images.push(image)
        return image
      }),
    }
    readonly textures = {
      exists: vi.fn(() => false),
      get: vi.fn(() => ({ setFilter: vi.fn() })),
    }
    // preload() charge aussi les sons (preloadAudio, #197), qui lisent le cache audio.
    readonly cache = { audio: { exists: vi.fn(() => false) } }
    readonly load = { image: vi.fn(), spritesheet: vi.fn(), audio: vi.fn() }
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

  it('preloads the map tiles sheet as 32 px frames', () => {
    const scene = new GameScene()
    const runtime = scene as unknown as InstanceType<typeof phaser.Scene>

    scene.preload()

    expect(runtime.load.spritesheet).toHaveBeenCalledWith(MAP_TILES_TEXTURE_KEY, MAP_TILES_ASSET_PATH, {
      frameWidth: MAP_TILE_FRAME_SIZE,
      frameHeight: MAP_TILE_FRAME_SIZE,
    })
  })

  it('waits for a state, then draws every tile from the tiles sheet below the other renderers', () => {
    const { scene, runtime } = createScene()
    scene.update()
    expect(runtime.images).toHaveLength(0)

    const state = makeState()
    scene.setGameState(state)
    scene.update()

    expect(runtime.images.map(({ x, y, texture, frame, depth }) => ({ x, y, texture, frame, depth }))).toEqual(
      [
        { x: 32, y: 32, position: { x: 0, y: 0 } },
        { x: 96, y: 32, position: { x: 1, y: 0 } },
        { x: 32, y: 96, position: { x: 0, y: 1 } },
        { x: 96, y: 96, position: { x: 1, y: 1 } },
      ].map(({ x, y, position }) => ({
        x,
        y,
        texture: MAP_TILES_TEXTURE_KEY,
        frame: mapTileFrame(state.map, position),
        depth: 0,
      })),
    )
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
    const images = [...runtime.images]
    scene.update()
    expect(runtime.images).toEqual(images)

    const next = structuredClone(state)
    next.map.tiles[1][1] = TileType.FLOOR
    const nextSnapshot = structuredClone(next)
    const crate = images.find(({ x, y }) => x === 96 && y === 96)!
    scene.setGameState(next)
    scene.update()

    expect(runtime.images).toEqual(images)
    expect(crate.frame).toBe(mapTileFrame(next.map, { x: 1, y: 1 }))
    expect(crate.destroy).not.toHaveBeenCalled()
    expect(state).toEqual(snapshot)
    expect(next).toEqual(nextSnapshot)
  })

  it('cleans up map and other renderers on shutdown and starts again without stale state', () => {
    const { scene, runtime } = createScene()
    scene.setGameState(makeState())
    scene.update()
    const images = [...runtime.images]

    runtime.events.emit('shutdown')
    for (const image of images) expect(image.destroy).toHaveBeenCalledOnce()
    for (const renderer of Object.values(otherRenderers)) expect(renderer.destroy).toHaveBeenCalledOnce()

    scene.create()
    scene.update()
    expect(runtime.images).toHaveLength(images.length)
    scene.setGameState(makeState())
    scene.update()
    expect(runtime.images).toHaveLength(images.length * 2)
  })

  it('still forwards transient explosions immediately when receiving a state', () => {
    const { scene, runtime } = createScene()
    const state = makeState()
    state.explosions.push({ id: 'e1', position: { x: 1, y: 1 }, range: 1 })

    scene.setGameState(state)

    expect(otherRenderers.explosion.render).toHaveBeenCalledExactlyOnceWith(state)
    expect(runtime.images).toHaveLength(0)
  })
})
