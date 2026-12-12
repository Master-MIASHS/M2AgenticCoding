import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { GameState } from '../../../../types/GameState'
import { TileType } from '../../../../types/Map'
import { createInitialState } from '../../../core/state'
import {
  CRATE_BREAKING_STEP_MS,
  MAP_TILE_FRAMES,
  MAP_TILE_FRAME_SIZE,
  MAP_TILES_ASSET_PATH,
  MAP_TILES_TEXTURE_KEY,
  mapTileFrame,
} from '../../renderers/mapTiles'
import { SUDDEN_DEATH_FALL_MS, SUDDEN_DEATH_WARNING_COLOR } from '../../renderers/SuddenDeathRenderer'
import { GameScene } from '../GameScene'

// Seuls Phaser et les renderers hors carte sont simulés : ce test exerce le
// branchement de GameScene au vrai MapRenderer et aux contrats officiels.
const phaser = vi.hoisted(() => {
  class Image {
    depth = 0
    readonly destroy = vi.fn()
    readonly setY = vi.fn((y: number) => {
      this.y = y
      return this
    })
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
      public y: number,
      readonly texture: string,
      public frame: number,
    ) {}
  }

  class Rectangle {
    readonly destroy = vi.fn()
    readonly setDepth = vi.fn(() => this)
    readonly setAlpha = vi.fn(() => this)
    readonly setScale = vi.fn(() => this)

    constructor(
      readonly x: number,
      readonly y: number,
      readonly fillColor?: number,
    ) {}
  }

  class Scene {
    readonly images: Image[] = []
    readonly rectangles: Rectangle[] = []
    readonly listeners = new Map<string, () => void>()
    readonly add = {
      image: vi.fn((x: number, y: number, texture: string, frame: number) => {
        const image = new Image(x, y, texture, frame)
        this.images.push(image)
        return image
      }),
      rectangle: vi.fn((x: number, y: number, _width: number, _height: number, fillColor?: number) => {
        const rectangle = new Rectangle(x, y, fillColor)
        this.rectangles.push(rectangle)
        return rectangle
      }),
      // Ombre du bloc annoncé par la mort subite.
      ellipse: vi.fn((x: number, y: number) => {
        const ellipse = new Rectangle(x, y)
        this.ellipses.push(ellipse)
        return ellipse
      }),
    }
    readonly ellipses: Rectangle[] = []
    readonly cameras = { main: { shake: vi.fn() } }
    readonly textures = {
      exists: vi.fn(() => false),
      get: vi.fn(() => ({ setFilter: vi.fn() })),
      // Pas de canvas : la poussière de la chute est simplement désactivée.
      createCanvas: vi.fn(() => null),
    }
    // preload() charge aussi les sons (preloadAudio, #197), qui lisent le cache audio.
    readonly cache = { audio: { exists: vi.fn(() => false) } }
    readonly load = { image: vi.fn(), spritesheet: vi.fn(), audio: vi.fn() }
    // Horloge de scène : lueur des points d'apparition, bris des caisses.
    readonly time = { now: 0, paused: false }
    readonly tweens = { pauseAll: vi.fn(), resumeAll: vi.fn() }
    readonly anims = { pauseAll: vi.fn(), resumeAll: vi.fn() }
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

const playerRendererOptions = vi.hoisted(() => [] as unknown[])
const preloadPlayerTextures = vi.hoisted(() => vi.fn())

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
    constructor(_scene: unknown, options: unknown) {
      playerRendererOptions.push(options)
    }
  },
  preloadPlayerTextures,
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

function createScene(config?: ConstructorParameters<typeof GameScene>[0]) {
  const scene = new GameScene(config)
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

    // Les cases gardent leurs images ; seule s'ajoute celle du bris de la caisse.
    expect(runtime.images.slice(0, images.length)).toEqual(images)
    expect(runtime.images).toHaveLength(images.length + 1)
    expect(runtime.images.at(-1)!.frame).toBe(MAP_TILE_FRAMES.crateBreaking[0])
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

  it('forwards every received state to the item renderer, so that no removal reason is missed', () => {
    const { scene } = createScene()
    const first = makeState()
    const second = makeState()

    scene.setGameState(first)
    scene.setGameState(second)

    expect(otherRenderers.item.render.mock.calls).toEqual([[first], [second]])
  })
})

describe('GameScene render clock', () => {
  beforeEach(() => vi.clearAllMocks())

  /** Casse la caisse (1,1) à 1000 ms, puis rend la scène à 1000 + 2,5 pas de bris. */
  function breakCrateHalfway() {
    const { scene, runtime } = createScene()
    const state = makeState()
    scene.setGameState(state)
    scene.update()

    const next = structuredClone(state)
    next.map.tiles[1][1] = TileType.FLOOR
    runtime.time.now = 1000
    scene.setGameState(next)
    scene.update()
    const breaking = runtime.images.at(-1)!
    runtime.time.now = 1000 + 2.5 * CRATE_BREAKING_STEP_MS
    scene.update()
    expect(breaking.frame).toBe(MAP_TILE_FRAMES.crateBreaking[2])
    return { scene, runtime, breaking }
  }

  it('resumes an animation where it was paused, even after 5 s of pause', () => {
    const { scene, runtime, breaking } = breakCrateHalfway()

    scene.setPaused(true)
    runtime.time.now += 5000 // Phaser 4 fait avancer time.now même en pause
    scene.update()
    scene.setPaused(false)
    scene.update()

    expect(breaking.frame).toBe(MAP_TILE_FRAMES.crateBreaking[2])
    expect(breaking.destroy).not.toHaveBeenCalled()

    runtime.time.now += CRATE_BREAKING_STEP_MS
    scene.update()
    expect(breaking.frame).toBe(MAP_TILE_FRAMES.crateBreaking[3])
  })

  it('follows the scene time unchanged when the game is never paused', () => {
    const { scene, runtime, breaking } = breakCrateHalfway()

    runtime.time.now += CRATE_BREAKING_STEP_MS
    scene.update()
    expect(breaking.frame).toBe(MAP_TILE_FRAMES.crateBreaking[3])

    runtime.time.now += CRATE_BREAKING_STEP_MS
    scene.update()
    expect(breaking.destroy).toHaveBeenCalledOnce()
  })
})

describe('GameScene danger zones (mode Facile)', () => {
  beforeEach(() => vi.clearAllMocks())

  /** Bombe au dernier tick (timer 1) en (0,0) : sa zone couvre (0,0) et (1,0)... sauf le mur. */
  function stateWithBomb(timer: number): GameState {
    const state = makeState()
    state.bombs.push({ id: 'b1', ownerId: 'p1', position: { x: 0, y: 0 }, range: 1, timer })
    return state
  }

  it('shows nothing by default, even for a bomb on its last tick', () => {
    const { scene, runtime } = createScene()
    scene.setGameState(stateWithBomb(1))
    scene.update()

    expect(runtime.rectangles).toHaveLength(0)
  })

  it('lights up the threatened cells when showDangerZones is on, then clears them on shutdown', () => {
    const { scene, runtime } = createScene({ showDangerZones: true })
    scene.setGameState(stateWithBomb(2))
    scene.update()
    expect(runtime.rectangles).toHaveLength(0)

    scene.setGameState(stateWithBomb(1))
    scene.update()
    // (0,0) et la case du dessous (0,1) ; le mur en (1,0) arrête le souffle.
    expect(runtime.rectangles.map(({ x, y }) => [x, y])).toEqual([
      [32, 32],
      [32, 96],
    ])

    runtime.events.emit('shutdown')
    for (const rectangle of runtime.rectangles) expect(rectangle.destroy).toHaveBeenCalledOnce()
  })
})

describe('GameScene player looks', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    playerRendererOptions.length = 0
  })

  it('preloads both player sheets', () => {
    const scene = new GameScene()
    scene.preload()

    expect(preloadPlayerTextures).toHaveBeenCalledExactlyOnceWith(scene)
  })

  it('passes playerLooks to the PlayerRenderer, and none by default', () => {
    createScene({ showDangerZones: true, playerLooks: { p1: 'alt' } })
    createScene()

    expect(playerRendererOptions[0]).toMatchObject({ playerLooks: { p1: 'alt' } })
    expect((playerRendererOptions[1] as { playerLooks?: unknown }).playerLooks).toBeUndefined()
  })
})

describe('GameScene sudden death', () => {
  beforeEach(() => vi.clearAllMocks())

  function warnedState(): GameState {
    const state = makeState()
    state.map.tiles[0][0] = TileType.FLOOR
    return { ...state, dangerWarnings: [{ x: 0, y: 0 }] }
  }

  it('marks announced cells at every level, without the easy mode option', () => {
    const { scene, runtime } = createScene()
    scene.setGameState(warnedState())
    scene.update()

    expect(runtime.rectangles.map(({ x, y, fillColor }) => [x, y, fillColor])).toEqual([
      [32, 32, SUDDEN_DEATH_WARNING_COLOR],
    ])
    expect(runtime.ellipses).toHaveLength(1)
  })

  it('drops the block when the announced cell becomes a wall, even between two frames', () => {
    const { scene, runtime } = createScene()
    scene.setGameState(warnedState())
    // Pas de frame entre l'annonce et le mur : la transition est vue à la réception.
    const walled = { ...warnedState(), dangerWarnings: [] }
    walled.map.tiles[0][0] = TileType.WALL
    scene.setGameState(walled)
    scene.update()

    const block = runtime.images.find(({ depth }) => depth > 0)!
    expect(block.texture).toBe(MAP_TILES_TEXTURE_KEY)
    expect(block.y).toBe(0)
    runtime.time.now = SUDDEN_DEATH_FALL_MS
    scene.update()
    expect(block.destroy).toHaveBeenCalledOnce()
    expect(runtime.cameras.main.shake).toHaveBeenCalledOnce()
  })

  it('clears the marks on shutdown', () => {
    const { scene, runtime } = createScene()
    scene.setGameState(warnedState())
    scene.update()

    runtime.events.emit('shutdown')

    for (const shape of [...runtime.rectangles, ...runtime.ellipses]) expect(shape.destroy).toHaveBeenCalledOnce()
  })
})
