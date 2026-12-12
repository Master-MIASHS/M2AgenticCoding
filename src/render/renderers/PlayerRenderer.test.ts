import type Phaser from 'phaser'
import { describe, expect, it, vi } from 'vitest'
import type { GameState } from '../../../types/GameState'
import { TileType } from '../../../types/Map'
import type { Player } from '../../../types/Player'
import { BLINK_LOW_ALPHA } from './animationMath'
import {
  DEFAULT_PLAYER_TINTS,
  NO_TINT,
  PLAYER_ALT_ASSET_PATH,
  PLAYER_ALT_TEXTURE_KEY,
  PLAYER_ASSET_PATH,
  PLAYER_IN_WALL_ALPHA,
  PLAYER_TEXTURE_KEY,
  PlayerRenderer,
  preloadPlayerTextures,
} from './PlayerRenderer'

interface SpriteMock {
  alpha: number
  angle: number
  scaleX: number
  scaleY: number
  anims: {
    currentAnim: { key: string } | null
    isPlaying: boolean
    stop: ReturnType<typeof vi.fn>
  }
  play: ReturnType<typeof vi.fn>
  setAlpha: ReturnType<typeof vi.fn>
  setAngle: ReturnType<typeof vi.fn>
  setDepth: ReturnType<typeof vi.fn>
  setDisplaySize: ReturnType<typeof vi.fn>
  setFrame: ReturnType<typeof vi.fn>
  setPosition: ReturnType<typeof vi.fn>
  setScale: ReturnType<typeof vi.fn>
  setTint: ReturnType<typeof vi.fn>
  destroy: ReturnType<typeof vi.fn>
}

function createSpriteMock(): SpriteMock {
  const sprite = {
    alpha: 1,
    angle: 0,
    scaleX: 1,
    scaleY: 1,
    anims: {
      currentAnim: null,
      isPlaying: false,
      stop: vi.fn(),
    },
    play: vi.fn(),
    setAlpha: vi.fn(),
    setAngle: vi.fn(),
    setDepth: vi.fn(),
    setDisplaySize: vi.fn(),
    setFrame: vi.fn(),
    setPosition: vi.fn(),
    setScale: vi.fn(),
    setTint: vi.fn(),
    destroy: vi.fn(),
  } as SpriteMock

  sprite.play.mockImplementation((key: string) => {
    sprite.anims.currentAnim = { key }
    sprite.anims.isPlaying = true
    return sprite
  })
  sprite.anims.stop.mockImplementation(() => {
    sprite.anims.isPlaying = false
    return sprite
  })
  sprite.setAlpha.mockImplementation((alpha: number) => {
    sprite.alpha = alpha
    return sprite
  })
  sprite.setAngle.mockReturnValue(sprite)
  sprite.setDepth.mockReturnValue(sprite)
  sprite.setDisplaySize.mockReturnValue(sprite)
  sprite.setFrame.mockReturnValue(sprite)
  sprite.setPosition.mockReturnValue(sprite)
  sprite.setScale.mockReturnValue(sprite)
  sprite.setTint.mockReturnValue(sprite)

  return sprite
}

function createSceneMock() {
  const frames = new Set<string>()
  const animations = new Set<string>()
  const sprites: SpriteMock[] = []
  const createdTextures = new Set<string>()
  const dustGrains: { destroy: ReturnType<typeof vi.fn> }[] = []
  const texture = {
    getSourceImage: vi.fn(() => ({ width: 1254, height: 1254 })),
    has: vi.fn((frameName: string) => frames.has(frameName)),
    add: vi.fn((frameName: string) => {
      frames.add(frameName)
      return {}
    }),
  }
  const scene = {
    textures: {
      get: vi.fn(() => texture),
      exists: vi.fn((key: string) => createdTextures.has(key)),
      createCanvas: vi.fn((key: string) => {
        createdTextures.add(key)
        const gradient = { addColorStop: vi.fn() }
        return {
          context: { createRadialGradient: vi.fn(() => gradient), fillRect: vi.fn() },
          refresh: vi.fn(),
        }
      }),
    },
    anims: {
      exists: vi.fn((animationKey: string) => animations.has(animationKey)),
      create: vi.fn((animation: { key: string }) => {
        animations.add(animation.key)
        return animation
      }),
    },
    add: {
      sprite: vi.fn(() => {
        const sprite = createSpriteMock()
        sprites.push(sprite)
        return sprite
      }),
      image: vi.fn(() => {
        const grain = {
          setDepth: vi.fn(),
          setTint: vi.fn(),
          setScale: vi.fn(),
          setAlpha: vi.fn(),
          destroy: vi.fn(),
        }
        for (const method of ['setDepth', 'setTint', 'setScale', 'setAlpha'] as const) {
          grain[method].mockReturnValue(grain)
        }
        dustGrains.push(grain)
        return grain
      }),
    },
    time: {
      now: 0,
    },
    tweens: {
      add: vi.fn(),
      killTweensOf: vi.fn(),
    },
  }

  return {
    scene: scene as unknown as Phaser.Scene,
    sceneMock: scene,
    texture,
    sprites,
    dustGrains,
  }
}

function player(overrides: Partial<Player> = {}): Player {
  return {
    id: 'player-1',
    position: { x: 1, y: 2 },
    direction: 'down',
    speed: 1,
    alive: true,
    ...overrides,
  }
}

function state(...players: Player[]): GameState {
  return {
    map: {
      width: 4,
      height: 4,
      tiles: Array.from({ length: 4 }, () =>
        Array.from({ length: 4 }, () => TileType.FLOOR),
      ),
      spawnPoints: [],
    },
    players,
    bombs: [],
    explosions: [],
    status: 'playing',
  }
}

describe('PlayerRenderer', () => {
  it('creates the texture frames and directional animations only once', () => {
    const { scene, sceneMock, texture } = createSceneMock()

    new PlayerRenderer(scene)
    new PlayerRenderer(scene)

    expect(texture.add).toHaveBeenCalledTimes(16)
    expect(sceneMock.anims.create).toHaveBeenCalledTimes(4)
    expect(sceneMock.anims.create).toHaveBeenCalledWith(
      expect.objectContaining({
        key: `${PLAYER_TEXTURE_KEY}-walk-down-8`,
        frameRate: 8,
        repeat: -1,
      }),
    )
  })

  it('isolates animations created with different textures and frame rates', () => {
    const { scene, sceneMock } = createSceneMock()

    new PlayerRenderer(scene, {
      textureKey: 'player-blue',
      walkFrameRate: 6,
    })
    new PlayerRenderer(scene, {
      textureKey: 'player-red',
      walkFrameRate: 12,
    })

    const createdAnimations = sceneMock.anims.create.mock.calls.map(
      ([animation]) =>
        animation as unknown as {
          key: string
          frameRate: number
          frames: { key: string }[]
        },
    )
    const blueAnimations = createdAnimations.filter(({ key }) =>
      key.startsWith('player-blue-walk-'),
    )
    const redAnimations = createdAnimations.filter(({ key }) =>
      key.startsWith('player-red-walk-'),
    )

    expect(createdAnimations).toHaveLength(8)
    expect(new Set(createdAnimations.map(({ key }) => key)).size).toBe(8)
    expect(blueAnimations).toHaveLength(4)
    expect(redAnimations).toHaveLength(4)
    expect(blueAnimations).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: 'player-blue-walk-down-6', frameRate: 6 }),
      ]),
    )
    expect(redAnimations).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: 'player-red-walk-down-12', frameRate: 12 }),
      ]),
    )
    expect(blueAnimations.flatMap(({ frames }) => frames)).toEqual(
      expect.arrayContaining([expect.objectContaining({ key: 'player-blue' })]),
    )
    expect(redAnimations.flatMap(({ frames }) => frames)).toEqual(
      expect.arrayContaining([expect.objectContaining({ key: 'player-red' })]),
    )
  })

  it('reuses a sprite and converts grid coordinates to tile centres', () => {
    const { scene, sceneMock, sprites } = createSceneMock()
    const renderer = new PlayerRenderer(scene, { tileSize: 64 })

    renderer.render(state(player()))
    const moved = state(
      player({
        position: { x: 2, y: 3 },
        direction: 'right',
      }),
    )
    renderer.render(moved)
    sceneMock.time.now = 200
    renderer.render(moved)

    expect(sceneMock.add.sprite).toHaveBeenCalledTimes(1)
    expect(sceneMock.add.sprite).toHaveBeenCalledWith(
      96,
      160,
      PLAYER_TEXTURE_KEY,
      `${PLAYER_TEXTURE_KEY}-down-0`,
    )
    expect(sprites[0].setPosition).toHaveBeenLastCalledWith(160, 224)
    expect(sprites[0].play).toHaveBeenCalledWith(
      `${PLAYER_TEXTURE_KEY}-walk-right-8`,
    )
  })

  it('uses a static directional frame while the player is idle', () => {
    const { scene, sprites } = createSceneMock()
    const renderer = new PlayerRenderer(scene)

    renderer.render(state(player({ direction: 'up' })))

    expect(sprites[0].anims.stop).toHaveBeenCalledOnce()
    expect(sprites[0].setFrame).toHaveBeenCalledWith(
      `${PLAYER_TEXTURE_KEY}-up-0`,
    )
  })

  it('starts the death tween once without modifying the player state', () => {
    const { scene, sceneMock } = createSceneMock()
    const renderer = new PlayerRenderer(scene)
    const deadPlayer = player({ alive: false })
    const gameState = state(deadPlayer)

    renderer.render(gameState)
    renderer.render(gameState)

    expect(sceneMock.tweens.add).toHaveBeenCalledTimes(1)
    expect(sceneMock.tweens.add).toHaveBeenCalledWith(
      expect.objectContaining({ alpha: 0, angle: 90, duration: 500 }),
    )
    expect(deadPlayer).toEqual(player({ alive: false }))
  })

  it('kicks up dust at the feet on the tile reached, only when the player changes tile', () => {
    const { scene, sceneMock } = createSceneMock()
    const renderer = new PlayerRenderer(scene, { tileSize: 64 })

    renderer.render(state(player()))
    expect(sceneMock.add.image).not.toHaveBeenCalled()

    renderer.render(state(player()))
    expect(sceneMock.add.image).not.toHaveBeenCalled()

    renderer.render(state(player({ position: { x: 2, y: 2 }, direction: 'right' })))
    // Le sprite glisse encore vers sa case : la poussière attend son arrivée.
    expect(sceneMock.add.image).not.toHaveBeenCalled()

    sceneMock.time.now = 200
    renderer.render(state(player({ position: { x: 2, y: 2 }, direction: 'right' })))
    const grains = sceneMock.add.image.mock.calls.length
    expect(grains).toBeGreaterThan(0)
    // Arrivée en (2, 2), centre à (160, 160) ; départ en (1, 2), centre à x = 96.
    // La traînée part des pieds (sous le centre) et recule vers la case quittée,
    // sans dépasser son centre.
    const calls = sceneMock.add.image.mock.calls as unknown as [number, number][]
    for (const [x, y] of calls) {
      expect(x).toBeGreaterThan(96)
      expect(x).toBeLessThanOrEqual(160)
      expect(y).toBeGreaterThan(160)
    }
    expect(Math.max(...calls.map(([x]) => x))).toBe(160)
  })

  it('kicks up the dust of a step once, when the sprite arrives', () => {
    const { scene, sceneMock } = createSceneMock()
    const renderer = new PlayerRenderer(scene, { moveDurationMs: 150 })
    const moved = state(player({ position: { x: 2, y: 2 } }))

    renderer.render(state(player()))
    renderer.render(moved)
    sceneMock.time.now = 100
    renderer.render(moved)
    expect(sceneMock.add.image).not.toHaveBeenCalled()

    sceneMock.time.now = 150
    renderer.render(moved)
    const grains = sceneMock.add.image.mock.calls.length
    expect(grains).toBeGreaterThan(0)

    sceneMock.time.now = 400
    renderer.render(moved)
    expect(sceneMock.add.image).toHaveBeenCalledTimes(grains)
  })

  it('kicks up the dust of the previous step when the next step arrives mid-slide', () => {
    const { scene, sceneMock } = createSceneMock()
    const renderer = new PlayerRenderer(scene, { moveDurationMs: 150 })

    renderer.render(state(player({ position: { x: 1, y: 2 } })))
    renderer.render(state(player({ position: { x: 2, y: 2 } })))
    expect(sceneMock.add.image).not.toHaveBeenCalled()

    sceneMock.time.now = 100
    renderer.render(state(player({ position: { x: 2, y: 2 } })))
    renderer.render(state(player({ position: { x: 3, y: 2 } })))

    expect(sceneMock.add.image).toHaveBeenCalled()
  })

  it('does not kick up dust for a dead player, even if it is moved', () => {
    const { scene, sceneMock } = createSceneMock()
    const renderer = new PlayerRenderer(scene)

    renderer.render(state(player({ alive: false })))
    renderer.render(state(player({ alive: false, position: { x: 2, y: 2 } })))

    expect(sceneMock.add.image).not.toHaveBeenCalled()
  })

  it('can be created without dust', () => {
    const { scene, sceneMock } = createSceneMock()
    const renderer = new PlayerRenderer(scene, { dust: false })

    renderer.render(state(player()))
    renderer.render(state(player({ position: { x: 2, y: 2 } })))

    expect(sceneMock.add.image).not.toHaveBeenCalled()
  })

  it('destroys the remaining dust with the renderer', () => {
    const { scene, sceneMock, dustGrains } = createSceneMock()
    const renderer = new PlayerRenderer(scene)

    renderer.render(state(player()))
    renderer.render(state(player({ position: { x: 2, y: 2 } })))
    sceneMock.time.now = 200
    renderer.render(state(player({ position: { x: 2, y: 2 } })))
    renderer.destroy()

    expect(dustGrains.length).toBeGreaterThan(0)
    for (const grain of dustGrains) {
      expect(grain.destroy).toHaveBeenCalledOnce()
    }
  })

  it('destroys sprites for players removed from the state', () => {
    const { scene, sceneMock, sprites } = createSceneMock()
    const renderer = new PlayerRenderer(scene)

    renderer.render(state(player()))
    renderer.render(state())

    expect(sceneMock.tweens.killTweensOf).toHaveBeenCalledWith(sprites[0])
    expect(sprites[0].destroy).toHaveBeenCalledOnce()
  })

  it('crops each frame with its horizontal offset, so the silhouette stays centred', () => {
    const { scene, texture } = createSceneMock()

    new PlayerRenderer(scene)

    // Planche de 1254 px : colonne 0 en x = 0, colonne 3 en x = 941 ; la ligne « droite » est la 3e.
    expect(texture.add).toHaveBeenCalledWith(`${PLAYER_TEXTURE_KEY}-down-0`, 0, 28, 0, 314, 314)
    expect(texture.add).toHaveBeenCalledWith(`${PLAYER_TEXTURE_KEY}-right-3`, 0, 905, 627, 313, 314)
  })

  it('places a new player directly, without sliding in', () => {
    const { scene, sprites } = createSceneMock()
    const renderer = new PlayerRenderer(scene, { tileSize: 64 })

    renderer.render(state(player({ position: { x: 1, y: 2 } })))

    expect(sprites[0].setPosition).toHaveBeenLastCalledWith(96, 160)
  })

  it('slides between two tiles instead of jumping', () => {
    const { scene, sceneMock, sprites } = createSceneMock()
    const renderer = new PlayerRenderer(scene, { tileSize: 64, moveDurationMs: 150 })
    const moved = state(player({ position: { x: 2, y: 2 } }))

    renderer.render(state(player({ position: { x: 1, y: 2 } })))
    renderer.render(moved)
    expect(sprites[0].setPosition).toHaveBeenLastCalledWith(96, 160)

    sceneMock.time.now = 75
    renderer.render(moved)
    expect(sprites[0].setPosition).toHaveBeenLastCalledWith(128, 160)

    sceneMock.time.now = 150
    renderer.render(moved)
    expect(sprites[0].setPosition).toHaveBeenLastCalledWith(160, 160)

    sceneMock.time.now = 400
    renderer.render(moved)
    expect(sprites[0].setPosition).toHaveBeenLastCalledWith(160, 160)
  })

  it('restarts from the displayed position when a new step arrives mid-slide', () => {
    const { scene, sceneMock, sprites } = createSceneMock()
    const renderer = new PlayerRenderer(scene, { tileSize: 64, moveDurationMs: 150 })

    renderer.render(state(player({ position: { x: 1, y: 2 } })))
    renderer.render(state(player({ position: { x: 2, y: 2 } })))
    sceneMock.time.now = 75
    renderer.render(state(player({ position: { x: 2, y: 2 } })))
    renderer.render(state(player({ position: { x: 3, y: 2 } })))
    expect(sprites[0].setPosition).toHaveBeenLastCalledWith(128, 160)

    sceneMock.time.now = 150
    renderer.render(state(player({ position: { x: 3, y: 2 } })))
    expect(sprites[0].setPosition).toHaveBeenLastCalledWith(176, 160)

    sceneMock.time.now = 225
    renderer.render(state(player({ position: { x: 3, y: 2 } })))
    expect(sprites[0].setPosition).toHaveBeenLastCalledWith(224, 160)
  })

  it('places the sprite directly when it would lag too far behind the state', () => {
    const { scene, sprites } = createSceneMock()
    const renderer = new PlayerRenderer(scene, { tileSize: 64, moveDurationMs: 150 })

    renderer.render(state(player({ position: { x: 0, y: 0 } })))
    renderer.render(state(player({ position: { x: 3, y: 0 } })))

    expect(sprites[0].setPosition).toHaveBeenLastCalledWith(224, 32)
  })

  it('moves directly when the slide duration is zero', () => {
    const { scene, sprites } = createSceneMock()
    const renderer = new PlayerRenderer(scene, { tileSize: 64, moveDurationMs: 0 })

    renderer.render(state(player({ position: { x: 1, y: 2 } })))
    renderer.render(state(player({ position: { x: 2, y: 2 } })))

    expect(sprites[0].setPosition).toHaveBeenLastCalledWith(160, 160)
  })

  it('keeps the walk animation for the whole slide, then goes idle', () => {
    const { scene, sceneMock, sprites } = createSceneMock()
    const renderer = new PlayerRenderer(scene, { moveDurationMs: 150, movementHoldMs: 50 })
    const moved = state(player({ position: { x: 2, y: 2 } }))

    renderer.render(state(player({ position: { x: 1, y: 2 } })))
    sprites[0].anims.stop.mockClear()
    renderer.render(moved)
    sceneMock.time.now = 100
    renderer.render(moved)
    expect(sprites[0].anims.stop).not.toHaveBeenCalled()

    sceneMock.time.now = 300
    renderer.render(moved)
    expect(sprites[0].anims.stop).toHaveBeenCalled()
  })
})

describe('PlayerRenderer tints', () => {
  it('keeps the colours of p1 and tints the next players so they can be told apart', () => {
    const { scene, sprites } = createSceneMock()
    const renderer = new PlayerRenderer(scene)

    renderer.render(state(player({ id: 'p1' }), player({ id: 'p2', position: { x: 3, y: 3 } })))

    expect(sprites[0].setTint).not.toHaveBeenCalled()
    expect(sprites[1].setTint).toHaveBeenCalledWith(DEFAULT_PLAYER_TINTS[1])
    expect(DEFAULT_PLAYER_TINTS[1]).not.toBe(NO_TINT)
  })

  it('applies the tints given as an option, in the order of the players', () => {
    const { scene, sprites } = createSceneMock()
    const renderer = new PlayerRenderer(scene, { playerTints: [0x88ccff, NO_TINT] })

    renderer.render(state(player({ id: 'p1' }), player({ id: 'p2', position: { x: 3, y: 3 } })))
    renderer.render(state(player({ id: 'p1' }), player({ id: 'p2', position: { x: 3, y: 3 } })))

    expect(sprites).toHaveLength(2)
    expect(sprites[0].setTint).toHaveBeenCalledOnce()
    expect(sprites[0].setTint).toHaveBeenCalledWith(0x88ccff)
    expect(sprites[1].setTint).not.toHaveBeenCalled()
  })
})

describe('PlayerRenderer looks', () => {
  /** Arguments de `scene.add.sprite` : x, y, texture, frame. */
  function spriteArgs(sceneMock: ReturnType<typeof createSceneMock>['sceneMock'], index: number): unknown[] {
    return (sceneMock.add.sprite.mock.calls as unknown[][])[index]
  }

  function textureOf(sceneMock: ReturnType<typeof createSceneMock>['sceneMock'], index: number): unknown {
    return spriteArgs(sceneMock, index)[2]
  }

  it('draws every player with the classic sheet by default', () => {
    const { scene, sceneMock } = createSceneMock()
    const renderer = new PlayerRenderer(scene)

    renderer.render(state(player({ id: 'p1' }), player({ id: 'p2', position: { x: 3, y: 3 } })))

    expect(textureOf(sceneMock, 0)).toBe(PLAYER_TEXTURE_KEY)
    expect(textureOf(sceneMock, 1)).toBe(PLAYER_TEXTURE_KEY)
    // Sans apparence alternative, sa planche n'est ni découpée ni animée.
    const animationKeys = sceneMock.anims.create.mock.calls.map(([animation]) => (animation as { key: string }).key)
    expect(animationKeys.some((key) => key.startsWith(PLAYER_ALT_TEXTURE_KEY))).toBe(false)
  })

  it('picks the texture of each player from playerLooks, classic when missing', () => {
    const { scene, sceneMock, sprites } = createSceneMock()
    const renderer = new PlayerRenderer(scene, { playerLooks: { p2: 'alt', p3: 'classic' } })

    renderer.render(
      state(
        player({ id: 'p1' }),
        player({ id: 'p2', position: { x: 3, y: 3 } }),
        player({ id: 'p3', position: { x: 0, y: 0 } }),
      ),
    )

    expect([0, 1, 2].map((index) => textureOf(sceneMock, index))).toEqual([
      PLAYER_TEXTURE_KEY,
      PLAYER_ALT_TEXTURE_KEY,
      PLAYER_TEXTURE_KEY,
    ])
    expect(spriteArgs(sceneMock, 1)[3]).toBe(`${PLAYER_ALT_TEXTURE_KEY}-down-0`)

    // Le joueur alternatif marche avec les animations de sa propre planche.
    renderer.render(
      state(
        player({ id: 'p1' }),
        player({ id: 'p2', position: { x: 3, y: 2 }, direction: 'up' }),
        player({ id: 'p3', position: { x: 0, y: 0 } }),
      ),
    )
    expect(sprites[1].play).toHaveBeenCalledWith(`${PLAYER_ALT_TEXTURE_KEY}-walk-up-8`)
    expect(sceneMock.anims.create).toHaveBeenCalledWith(
      expect.objectContaining({ key: `${PLAYER_ALT_TEXTURE_KEY}-walk-up-8` }),
    )
  })

  it('preloads both sheets once', () => {
    const load = { image: vi.fn() }
    const loaded = new Set<string>([PLAYER_TEXTURE_KEY])
    const scene = { load, textures: { exists: (key: string) => loaded.has(key) } } as unknown as Phaser.Scene

    preloadPlayerTextures(scene)

    expect(load.image).toHaveBeenCalledExactlyOnceWith(PLAYER_ALT_TEXTURE_KEY, PLAYER_ALT_ASSET_PATH)
    expect(PLAYER_ASSET_PATH).not.toBe(PLAYER_ALT_ASSET_PATH)
  })
})

/** Joueur avec le champ `invincibleMs` attendu du Core (pas encore dans types/Player.ts). */
function invinciblePlayer(invincibleMs: number, overrides: Partial<Player> = {}): Player {
  return { ...player(overrides), invincibleMs } as Player
}

function stateWithCrateAt(x: number, y: number, ...players: Player[]): GameState {
  const gameState = state(...players)
  gameState.map.tiles[y][x] = TileType.WALL_DESTRUCTIBLE
  return gameState
}

describe('PlayerRenderer invincibility and wall-pass', () => {
  it('blinks while invincibleMs > 0, then is opaque again at 0', () => {
    const { scene, sceneMock, sprites } = createSceneMock()
    const renderer = new PlayerRenderer(scene, { dust: false })

    const alphas = new Set<number>()
    for (let now = 0; now < 500; now += 20) {
      sceneMock.time.now = now
      renderer.render(state(invinciblePlayer(1500)))
      alphas.add(sprites[0].alpha)
    }
    expect([...alphas].sort()).toEqual([BLINK_LOW_ALPHA, 1].sort())

    sceneMock.time.now = 0 // phase où le clignotement serait au plus faible
    renderer.render(state(invinciblePlayer(0)))
    expect(sprites[0].alpha).toBe(1)

    renderer.render(state(player()))
    expect(sprites[0].alpha).toBe(1)
  })

  it('is half transparent on a crate it can walk through, and opaque once out', () => {
    const { scene, sceneMock, sprites } = createSceneMock()
    const renderer = new PlayerRenderer(scene, { dust: false })
    const wallPass = { abilities: { canPassDestructible: true } }

    renderer.render(stateWithCrateAt(1, 2, player(wallPass)))
    expect(PLAYER_IN_WALL_ALPHA).toBe(0.5)
    expect(sprites[0].alpha).toBe(PLAYER_IN_WALL_ALPHA)

    sceneMock.time.now = 1000
    renderer.render(stateWithCrateAt(1, 2, player({ ...wallPass, position: { x: 2, y: 2 } })))
    expect(sprites[0].alpha).toBe(1)
  })

  it('stays opaque on a crate without the wall-pass ability', () => {
    const { scene, sprites } = createSceneMock()
    const renderer = new PlayerRenderer(scene, { dust: false })

    renderer.render(stateWithCrateAt(1, 2, player()))
    renderer.render(stateWithCrateAt(1, 2, player({ abilities: { canPassDestructible: false } })))

    expect(sprites[0].alpha).toBe(1)
  })

  it('blinks around the half transparency when invincible inside a crate', () => {
    const { scene, sceneMock, sprites } = createSceneMock()
    const renderer = new PlayerRenderer(scene, { dust: false })
    const inCrate = invinciblePlayer(1000, { abilities: { canPassDestructible: true } })

    const alphas = new Set<number>()
    for (let now = 0; now < 500; now += 20) {
      sceneMock.time.now = now
      renderer.render(stateWithCrateAt(1, 2, inCrate))
      alphas.add(sprites[0].alpha)
    }

    expect([...alphas].sort()).toEqual(
      [PLAYER_IN_WALL_ALPHA, PLAYER_IN_WALL_ALPHA * BLINK_LOW_ALPHA].sort(),
    )
  })

  it('leaves the death tween alone, even for an invincible player on a crate', () => {
    const { scene, sceneMock, sprites } = createSceneMock()
    const renderer = new PlayerRenderer(scene, { dust: false })
    const dead = invinciblePlayer(1000, { alive: false, abilities: { canPassDestructible: true } })

    renderer.render(stateWithCrateAt(1, 2, dead))
    sceneMock.time.now = 60
    renderer.render(stateWithCrateAt(1, 2, dead))

    expect(sceneMock.tweens.add).toHaveBeenCalledTimes(1)
    expect(sceneMock.tweens.add).toHaveBeenCalledWith(expect.objectContaining({ alpha: 0 }))
    expect(sprites[0].setAlpha).not.toHaveBeenCalled()
  })
})
