import type Phaser from 'phaser'
import { describe, expect, it, vi } from 'vitest'
import type { Bomb } from '../../../types/Bomb'
import {
  BOMB_ASSET_PATH,
  BOMB_FRAME_SIZE,
  BOMB_IDLE_FRAME,
  BOMB_TEXTURE_KEY,
  BombRenderer,
  preloadBombTexture,
} from './BombRenderer'

// Les tests fixent eux-mêmes la durée de mèche de la configuration centrale : un
// réglage de gameplay changé par Bombs/Objects ne doit pas les faire échouer. Elle
// diffère de la vraie (3 ticks), pour prouver que le renderer lit la configuration.
vi.mock('../../objects/config', () => ({ BOMB_FUSION_TICKS: 4 }))

/** Première frame de la ligne du corps chauffé (voir src/render/sprites/bomb.mjs). */
const HOT_FIRST_FRAME = 9
const TILE_SIZE = 64
const BASE_SCALE = TILE_SIZE / BOMB_FRAME_SIZE

interface SpriteMock {
  x: number
  y: number
  frame: number | string
  scaleX: number
  scaleY: number
  setDepth: ReturnType<typeof vi.fn>
  setDisplaySize: ReturnType<typeof vi.fn>
  setPosition: ReturnType<typeof vi.fn>
  setFrame: ReturnType<typeof vi.fn>
  setScale: ReturnType<typeof vi.fn>
  destroy: ReturnType<typeof vi.fn>
}

function createSpriteMock(x: number, y: number, frame: number | string): SpriteMock {
  const sprite = {
    x,
    y,
    frame,
    scaleX: 1,
    scaleY: 1,
    setDepth: vi.fn(),
    setDisplaySize: vi.fn((width: number, height: number) => {
      sprite.scaleX = width / BOMB_FRAME_SIZE
      sprite.scaleY = height / BOMB_FRAME_SIZE
      return sprite
    }),
    setPosition: vi.fn((newX: number, newY: number) => {
      sprite.x = newX
      sprite.y = newY
      return sprite
    }),
    setFrame: vi.fn((newFrame: number | string) => {
      sprite.frame = newFrame
      return sprite
    }),
    setScale: vi.fn((scaleX: number, scaleY: number) => {
      sprite.scaleX = scaleX
      sprite.scaleY = scaleY
      return sprite
    }),
    destroy: vi.fn(),
  } as SpriteMock

  return sprite
}

function createSceneMock({ textureLoaded = true } = {}) {
  const sprites: SpriteMock[] = []
  const texture = { setFilter: vi.fn() }
  const scene = {
    textures: {
      exists: vi.fn(() => textureLoaded),
      get: vi.fn(() => texture),
    },
    load: {
      spritesheet: vi.fn(),
    },
    add: {
      sprite: vi.fn((x: number, y: number, _key: string, frame: number | string) => {
        const sprite = createSpriteMock(x, y, frame)
        sprites.push(sprite)
        return sprite
      }),
    },
    time: {
      now: 0,
    },
  }

  return {
    scene: scene as unknown as Phaser.Scene,
    sceneMock: scene,
    texture,
    sprites,
  }
}

function bomb(overrides: Partial<Bomb> = {}): Bomb {
  return {
    id: 'bomb-1',
    ownerId: 'player-1',
    position: { x: 2, y: 3 },
    range: 2,
    // Bombe qui vient d'être posée, avec la mèche simulée de 4 ticks.
    timer: 4,
    ...overrides,
  }
}

/** Fait avancer l'horloge de la scène et rend l'état, comme le fait update() à chaque frame. */
function renderAt(
  renderer: BombRenderer,
  sceneMock: { time: { now: number } },
  now: number,
  ...bombs: Bomb[]
): void {
  sceneMock.time.now = now
  renderer.render({ bombs })
}

function isHot(sprite: SpriteMock): boolean {
  return Number(sprite.frame) >= HOT_FIRST_FRAME
}

describe('preloadBombTexture', () => {
  it('loads the sheet as 32 px frames only when the texture is missing', () => {
    const missing = createSceneMock({ textureLoaded: false })
    preloadBombTexture(missing.scene)
    expect(missing.sceneMock.load.spritesheet).toHaveBeenCalledWith(
      BOMB_TEXTURE_KEY,
      BOMB_ASSET_PATH,
      { frameWidth: 32, frameHeight: 32 },
    )

    const loaded = createSceneMock()
    preloadBombTexture(loaded.scene)
    expect(loaded.sceneMock.load.spritesheet).not.toHaveBeenCalled()
  })
})

describe('BombRenderer', () => {
  it('displays the pixel-art sheet without smoothing', () => {
    const { scene, texture } = createSceneMock()

    new BombRenderer(scene)

    // 1 = Phaser.Textures.FilterMode.NEAREST
    expect(texture.setFilter).toHaveBeenCalledWith(1)
  })

  it('creates one sprite per bomb, centred on its tile, and keeps it across renders', () => {
    const { scene, sceneMock, sprites } = createSceneMock()
    const renderer = new BombRenderer(scene)

    renderAt(renderer, sceneMock, 0, bomb({ id: 'a' }), bomb({ id: 'b', position: { x: 0, y: 0 } }))
    renderAt(renderer, sceneMock, 16, bomb({ id: 'a' }), bomb({ id: 'b', position: { x: 0, y: 0 } }))

    expect(sprites).toHaveLength(2)
    expect(sceneMock.add.sprite).toHaveBeenNthCalledWith(
      1,
      2.5 * TILE_SIZE,
      3.5 * TILE_SIZE,
      BOMB_TEXTURE_KEY,
      BOMB_IDLE_FRAME,
    )
    for (const sprite of sprites) {
      expect(sprite.setDepth).toHaveBeenCalledWith(5)
      expect(sprite.setDisplaySize).toHaveBeenCalledWith(TILE_SIZE, TILE_SIZE)
    }
  })

  it('follows a bomb whose position changes', () => {
    const { scene, sceneMock, sprites } = createSceneMock()
    const renderer = new BombRenderer(scene)

    renderAt(renderer, sceneMock, 0, bomb())
    renderAt(renderer, sceneMock, 16, bomb({ position: { x: 4, y: 3 } }))

    expect(sprites[0].x).toBe(4.5 * TILE_SIZE)
    expect(sprites[0].y).toBe(3.5 * TILE_SIZE)
  })

  it('shortens the fuse as the timer runs down', () => {
    const { scene, sceneMock, sprites } = createSceneMock()
    const renderer = new BombRenderer(scene)
    const frames = [4, 3, 2, 1].map((timer) => {
      renderAt(renderer, sceneMock, 0, bomb({ timer }))
      return sprites[0].frame
    })

    // Une longueur de mèche par palier, chacune suivie de ses deux variantes d'étincelle.
    expect(frames).toEqual([1, 3, 5, 7])
  })

  it('alternates the two spark variants', () => {
    const { scene, sceneMock, sprites } = createSceneMock()
    const renderer = new BombRenderer(scene)
    const frames = [0, 90, 180].map((now) => {
      renderAt(renderer, sceneMock, now, bomb())
      return sprites[0].frame
    })

    expect(frames).toEqual([1, 2, 1])
  })

  it('blinks only in the second half of the fuse, faster and faster', () => {
    const { scene, sceneMock, sprites } = createSceneMock()
    const renderer = new BombRenderer(scene)
    let now = 0
    const blinksDuringOneSecond = (timer: number) => {
      let changes = 0
      let wasHot = isHot(sprites[0])
      for (const end = now + 1000; now < end; now += 10) {
        renderAt(renderer, sceneMock, now, bomb({ timer }))
        changes += isHot(sprites[0]) === wasHot ? 0 : 1
        wasHot = isHot(sprites[0])
      }
      return changes
    }

    renderAt(renderer, sceneMock, now, bomb())
    // Un quart de la mèche consumé : pas encore de clignotement.
    expect(blinksDuringOneSecond(3)).toBe(0)

    const halfway = blinksDuringOneSecond(2)
    const lastTick = blinksDuringOneSecond(0)
    expect(halfway).toBeGreaterThanOrEqual(4)
    expect(lastTick).toBeGreaterThan(2 * halfway)
  })

  it('takes the fuse duration from the central configuration, unless fuseDuration is given', () => {
    const configured = createSceneMock()
    renderAt(new BombRenderer(configured.scene), configured.sceneMock, 0, bomb({ timer: 1 }))
    // BOMB_FUSION_TICKS vaut 4 ici : avec 1 tick restant, les trois quarts de la mèche sont consumés.
    expect(configured.sprites[0].frame).toBe(7)

    const overridden = createSceneMock()
    const renderer = new BombRenderer(overridden.scene, { fuseDuration: 1 })
    renderAt(renderer, overridden.sceneMock, 0, bomb({ timer: 1 }))
    // Avec une mèche d'un seul tick, la même bombe vient d'être posée.
    expect(overridden.sprites[0].frame).toBe(1)
  })

  it('breathes around its normal size, squashing as much as it stretches', () => {
    const { scene, sceneMock, sprites } = createSceneMock()
    const renderer = new BombRenderer(scene)
    const scales: number[] = []

    for (let now = 0; now <= 900; now += 10) {
      renderAt(renderer, sceneMock, now, bomb())
      scales.push(sprites[0].scaleX)
      expect(sprites[0].scaleX + sprites[0].scaleY).toBeCloseTo(2 * BASE_SCALE)
    }

    expect(Math.max(...scales)).toBeGreaterThan(BASE_SCALE * 1.05)
    expect(Math.max(...scales)).toBeLessThanOrEqual(BASE_SCALE * 1.06 + 1e-9)
    expect(Math.min(...scales)).toBeLessThan(BASE_SCALE * 0.95)
  })

  it('does not breathe when pulseAmplitude is 0', () => {
    const { scene, sceneMock, sprites } = createSceneMock()
    const renderer = new BombRenderer(scene, { pulseAmplitude: 0 })

    for (let now = 0; now <= 900; now += 50) {
      renderAt(renderer, sceneMock, now, bomb())
      expect(sprites[0].scaleX).toBe(BASE_SCALE)
      expect(sprites[0].scaleY).toBe(BASE_SCALE)
    }
  })

  it('removes the sprite of a bomb that left the state', () => {
    const { scene, sceneMock, sprites } = createSceneMock()
    const renderer = new BombRenderer(scene)

    renderAt(renderer, sceneMock, 0, bomb())
    renderAt(renderer, sceneMock, 16)
    expect(sprites[0].destroy).toHaveBeenCalledOnce()

    // Une bombe qui revient avec le même id reçoit un nouveau sprite.
    renderAt(renderer, sceneMock, 32, bomb())
    expect(sprites).toHaveLength(2)
  })

  it('destroys every sprite on destroy()', () => {
    const { scene, sceneMock, sprites } = createSceneMock()
    const renderer = new BombRenderer(scene)

    renderAt(renderer, sceneMock, 0, bomb({ id: 'a' }), bomb({ id: 'b' }))
    renderer.destroy()

    for (const sprite of sprites) {
      expect(sprite.destroy).toHaveBeenCalledOnce()
    }
  })
})
