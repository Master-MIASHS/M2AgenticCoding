import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { GameState } from '../../../../types/GameState'
import { TileType } from '../../../../types/Map'

// Phaser a besoin d'un vrai canvas : Scene est remplacée par une doublure qui
// garde seulement ce dont GameScene dépend (chargeur pour preload(), émetteur
// d'événements pour shutdown()).
const fakes = vi.hoisted(() => {
  class FakeScene {
    readonly textures = { exists: () => true }
    readonly load = { image: vi.fn() }
    readonly time = { now: 0, paused: false }
    readonly tweens = { pauseAll: vi.fn(), resumeAll: vi.fn() }
    readonly anims = { pauseAll: vi.fn(), resumeAll: vi.fn() }
    private readonly handlers = new Map<string, { fn: () => void; ctx: unknown }>()
    readonly events = {
      once: (event: string, fn: () => void, ctx: unknown) => this.handlers.set(event, { fn, ctx }),
      emit: (event: string) => {
        const handler = this.handlers.get(event)
        this.handlers.delete(event)
        handler?.fn.call(handler.ctx)
      },
    }
  }

  class FakeAudioManager {
    static instances: FakeAudioManager[] = []
    readonly update = vi.fn()
    readonly destroy = vi.fn()
    readonly setDucked = vi.fn()
    constructor(readonly scene: unknown) {
      FakeAudioManager.instances.push(this)
    }
  }

  const renderers: { render: ReturnType<typeof vi.fn> }[] = []
  const fakeRenderer = () =>
    class {
      render = vi.fn()
      destroy = vi.fn()
      constructor() {
        renderers.push(this)
      }
    }

  return {
    FakeScene,
    FakeAudioManager,
    fakeRenderer,
    renderers,
    preloadAudio: vi.fn(),
    preloadItemTexture: vi.fn(),
  }
})

vi.mock('phaser', () => ({
  default: { Scene: fakes.FakeScene, Scenes: { Events: { SHUTDOWN: 'shutdown' } } },
}))
vi.mock('../../audio', () => ({
  AudioManager: fakes.FakeAudioManager,
  preloadAudio: fakes.preloadAudio,
}))
vi.mock('../../renderers/MapRenderer', () => ({ MapRenderer: fakes.fakeRenderer() }))
vi.mock('../../renderers/PlayerRenderer', () => ({
  PLAYER_ASSET_PATH: '',
  PLAYER_TEXTURE_KEY: '',
  PlayerRenderer: fakes.fakeRenderer(),
  preloadPlayerTextures: vi.fn(),
}))
vi.mock('../../renderers/BombRenderer', () => ({
  BombRenderer: fakes.fakeRenderer(),
  preloadBombTexture: vi.fn(),
}))
vi.mock('../../renderers/EnemyRenderer', () => ({
  EnemyRenderer: fakes.fakeRenderer(),
  preloadEnemyTexture: vi.fn(),
}))
vi.mock('../../renderers/ExplosionRenderer', () => ({
  ExplosionRenderer: fakes.fakeRenderer(),
  preloadExplosionTexture: vi.fn(),
}))
vi.mock('../../renderers/ItemRenderer', () => ({
  ItemRenderer: fakes.fakeRenderer(),
  preloadItemTexture: fakes.preloadItemTexture,
}))

const { GameScene } = await import('../GameScene')

const state: GameState = {
  map: { width: 1, height: 1, tiles: [[TileType.FLOOR]], spawnPoints: [] },
  players: [],
  bombs: [],
  explosions: [],
  status: 'playing',
}

function createScene() {
  const scene = new GameScene()
  scene.create()
  return { scene, audio: fakes.FakeAudioManager.instances.at(-1)! }
}

describe('GameScene — AudioManager', () => {
  beforeEach(() => {
    fakes.FakeAudioManager.instances = []
    vi.clearAllMocks()
  })

  it('précharge les sons dans preload(), après les textures', () => {
    const scene = new GameScene()
    scene.preload()
    expect(fakes.preloadAudio).toHaveBeenCalledExactlyOnceWith(scene)
    expect(fakes.preloadAudio.mock.invocationCallOrder[0]).toBeGreaterThan(
      fakes.preloadItemTexture.mock.invocationCallOrder[0],
    )
  })

  it('crée l’AudioManager dans create(), lié à la scène', () => {
    const { scene, audio } = createScene()
    expect(fakes.FakeAudioManager.instances).toHaveLength(1)
    expect(audio.scene).toBe(scene)
  })

  it('transmet chaque état reçu par setGameState() à l’AudioManager', () => {
    const { scene, audio } = createScene()
    const next = { ...state, status: 'won' as const }
    scene.setGameState(state)
    scene.setGameState(next)
    expect(audio.update.mock.calls).toEqual([[state], [next]])
  })

  it('détruit l’AudioManager au shutdown et ne lui transmet plus rien ensuite', () => {
    const { scene, audio } = createScene()
    scene.events.emit('shutdown')
    expect(audio.destroy).toHaveBeenCalledTimes(1)
    scene.setGameState(state)
    expect(audio.update).not.toHaveBeenCalled()
  })
})

describe('GameScene — pause', () => {
  beforeEach(() => {
    fakes.FakeAudioManager.instances = []
    fakes.renderers.length = 0
    vi.clearAllMocks()
  })

  it('setPaused(true) fige horloge, tweens et animations, et baisse la musique', () => {
    const { scene, audio } = createScene()
    scene.setPaused(true)
    expect(scene.time.paused).toBe(true)
    expect(scene.tweens.pauseAll).toHaveBeenCalledTimes(1)
    expect(scene.anims.pauseAll).toHaveBeenCalledTimes(1)
    expect(audio.setDucked).toHaveBeenLastCalledWith(true)

    scene.setPaused(false)
    expect(scene.time.paused).toBe(false)
    expect(scene.tweens.resumeAll).toHaveBeenCalledTimes(1)
    expect(scene.anims.resumeAll).toHaveBeenCalledTimes(1)
    expect(audio.setDucked).toHaveBeenLastCalledWith(false)
  })

  it('ne redessine plus rien en pause : les animations calculées sur time.now restent figées', () => {
    const { scene } = createScene()
    scene.setGameState(state)
    fakes.renderers.forEach((r) => r.render.mockClear())

    scene.setPaused(true)
    scene.update()
    expect(fakes.renderers.every((r) => r.render.mock.calls.length === 0)).toBe(true)

    scene.setPaused(false)
    scene.update()
    expect(fakes.renderers.every((r) => r.render.mock.calls.length === 1)).toBe(true)
  })
})
