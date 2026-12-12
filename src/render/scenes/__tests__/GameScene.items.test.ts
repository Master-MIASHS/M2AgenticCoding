import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { GameState } from '../../../../types/GameState'
import type { Item } from '../../../../types/Item'
import { TileType } from '../../../../types/Map'

// Ce test garde le vrai ItemRenderer : il vérifie que GameScene lui transmet
// chaque état reçu, pour qu'aucune raison de retrait (`removedItems`) ne se perde
// quand deux états arrivent entre deux frames. Phaser et les autres renderers
// sont remplacés par des doublures.
const fakes = vi.hoisted(() => {
  class FakeSprite {
    alpha = 1
    scaleX = 1
    scaleY = 1
    readonly destroy = vi.fn()
    constructor(
      public x: number,
      public y: number,
    ) {}
    setDepth() {
      return this
    }
    setDisplaySize() {
      return this
    }
    setFrame() {
      return this
    }
    setTint() {
      return this
    }
    setPosition(x: number, y: number) {
      this.x = x
      this.y = y
      return this
    }
    setScale(x: number, y: number) {
      this.scaleX = x
      this.scaleY = y
      return this
    }
    setAlpha(alpha: number) {
      this.alpha = alpha
      return this
    }
  }

  class FakeScene {
    readonly sprites: FakeSprite[] = []
    readonly textures = { exists: () => true, get: () => ({ setFilter: vi.fn() }) }
    readonly add = {
      sprite: (x: number, y: number) => {
        const sprite = new FakeSprite(x, y)
        this.sprites.push(sprite)
        return sprite
      },
    }
    readonly time = { now: 0, paused: false }
    readonly tweens = { pauseAll: vi.fn(), resumeAll: vi.fn() }
    readonly anims = { pauseAll: vi.fn(), resumeAll: vi.fn() }
    readonly events = { once: vi.fn() }
  }

  const fakeRenderer = () =>
    class {
      render = vi.fn()
      destroy = vi.fn()
    }

  return { FakeScene, fakeRenderer }
})

vi.mock('phaser', () => ({
  default: { Scene: fakes.FakeScene, Scenes: { Events: { SHUTDOWN: 'shutdown' } } },
}))
vi.mock('../../audio', () => ({
  AudioManager: class {
    update = vi.fn()
    setDucked = vi.fn()
    destroy = vi.fn()
  },
  preloadAudio: vi.fn(),
}))
vi.mock('../../renderers/MapRenderer', () => ({ MapRenderer: fakes.fakeRenderer() }))
vi.mock('../../renderers/PlayerRenderer', () => ({
  PLAYER_ASSET_PATH: '',
  PLAYER_TEXTURE_KEY: '',
  PlayerRenderer: fakes.fakeRenderer(),
  preloadPlayerTextures: vi.fn(),
}))
vi.mock('../../renderers/BombRenderer', () => ({ BombRenderer: fakes.fakeRenderer(), preloadBombTexture: vi.fn() }))
vi.mock('../../renderers/EnemyRenderer', () => ({ EnemyRenderer: fakes.fakeRenderer(), preloadEnemyTexture: vi.fn() }))
vi.mock('../../renderers/ExplosionRenderer', () => ({
  ExplosionRenderer: fakes.fakeRenderer(),
  preloadExplosionTexture: vi.fn(),
}))

const { GameScene } = await import('../GameScene')
const { ITEM_DEPARTURE_MS } = await import('../../renderers/ItemRenderer')

const TILE_SIZE = 64
const bonus: Item = { id: 'item-1', position: { x: 2, y: 3 }, itemType: 'boost', effect: { stat: 'speed', value: 1 } }

function state(overrides: Partial<GameState> = {}): GameState {
  return {
    map: { width: 4, height: 4, tiles: [[TileType.FLOOR]], spawnPoints: [] },
    players: [],
    bombs: [],
    explosions: [],
    items: [],
    status: 'playing',
    ...overrides,
  }
}

function createScene() {
  const scene = new GameScene()
  const runtime = scene as unknown as InstanceType<typeof fakes.FakeScene>
  scene.create()
  return { scene, runtime }
}

describe('GameScene — bonus retirés entre deux frames', () => {
  beforeEach(() => vi.clearAllMocks())

  it('joue l’effet « ramassé » même si l’état suivant arrive avant la frame', () => {
    const { scene, runtime } = createScene()
    scene.setGameState(state({ items: [bonus] }))
    scene.update()
    const [token] = runtime.sprites

    // Deux états sans update() entre eux : le second n'a plus la raison du retrait.
    runtime.time.now = 100
    scene.setGameState(state({ removedItems: [{ id: bonus.id, position: bonus.position, reason: 'picked' }] }))
    scene.setGameState(state({ removedItems: [] }))
    runtime.time.now = 100 + ITEM_DEPARTURE_MS.picked / 2
    scene.update()

    // Le jeton monte et s'efface (ramassé), sans éclat générique de disparition.
    expect(runtime.sprites).toHaveLength(1)
    expect(token.destroy).not.toHaveBeenCalled()
    expect(token.y).toBeLessThan(3.5 * TILE_SIZE)
    expect(token.alpha).toBeLessThan(1)

    runtime.time.now = 100 + ITEM_DEPARTURE_MS.picked
    scene.update()
    expect(token.destroy).toHaveBeenCalledOnce()
    expect(runtime.sprites).toHaveLength(1)
  })
})
