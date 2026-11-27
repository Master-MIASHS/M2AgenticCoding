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
    constructor(readonly scene: unknown) {
      FakeAudioManager.instances.push(this)
    }
  }

  const fakeRenderer = () =>
    class {
      render = vi.fn()
      destroy = vi.fn()
    }

  return {
    FakeScene,
    FakeAudioManager,
    fakeRenderer,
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
vi.mock('../../renderers/PlayerRenderer', () => ({
  PLAYER_ASSET_PATH: '',
  PLAYER_TEXTURE_KEY: '',
  PlayerRenderer: fakes.fakeRenderer(),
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
