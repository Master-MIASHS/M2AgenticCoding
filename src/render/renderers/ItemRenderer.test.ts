import type Phaser from 'phaser'
import { describe, expect, it, vi } from 'vitest'
import type { Effect } from '../../../types/Effect'
import type { GameState, RemovedItem } from '../../../types/GameState'
import type { Item } from '../../../types/Item'
import {
  ITEM_ASSET_PATH,
  ITEM_DEPARTURE_MS,
  ITEM_FRAME_SIZE,
  ITEM_ICON_ROWS,
  ITEM_TEXTURE_KEY,
  ItemRenderer,
  itemIcon,
  preloadItemTexture,
  type ItemRendererOptions,
} from './ItemRenderer'
import { ITEM_ICON_ORDER } from '../sprites/itemIcons.mjs'
import { RenderClock } from './renderClock'

// Les tests fixent eux-mêmes le délai de disparition de la configuration centrale,
// pour ne pas dépendre d'un réglage de gameplay changé par Bombs/Objects. Il
// diffère du vrai (undefined), pour prouver que le renderer lit la configuration.
const SIMULATED_DESPAWN_TICKS = 8
const config = vi.hoisted(() => ({ ITEM_DESPAWN_TICKS: 8 as number | undefined }))
vi.mock('../../objects/config', () => config)

const SHEET_COLUMNS = 4
const WALL_PASS_FIRST_FRAME = 6 * SHEET_COLUMNS
const VANISH_FIRST_FRAME = 8 * SHEET_COLUMNS
const TILE_SIZE = 64

interface SpriteMock {
  x: number
  y: number
  frame: number | string
  scaleX: number
  scaleY: number
  alpha: number
  tint: number
  setDepth: ReturnType<typeof vi.fn>
  setDisplaySize: ReturnType<typeof vi.fn>
  setPosition: ReturnType<typeof vi.fn>
  setFrame: ReturnType<typeof vi.fn>
  setScale: ReturnType<typeof vi.fn>
  setAlpha: ReturnType<typeof vi.fn>
  setTint: ReturnType<typeof vi.fn>
  destroy: ReturnType<typeof vi.fn>
}

function createSpriteMock(x: number, y: number, frame: number | string): SpriteMock {
  const sprite = {
    x,
    y,
    frame,
    scaleX: 1,
    scaleY: 1,
    alpha: 1,
    tint: 0xffffff,
    setDepth: vi.fn(),
    setDisplaySize: vi.fn((width: number, height: number) => {
      sprite.scaleX = width / ITEM_FRAME_SIZE
      sprite.scaleY = height / ITEM_FRAME_SIZE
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
    setAlpha: vi.fn((alpha: number) => {
      sprite.alpha = alpha
      return sprite
    }),
    setTint: vi.fn((tint: number) => {
      sprite.tint = tint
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

function item(overrides: Partial<Item> = {}): Item {
  return {
    id: 'item-1',
    position: { x: 2, y: 3 },
    itemType: 'boost',
    effect: { stat: 'speed', value: 1 },
    ...overrides,
  }
}

function state(...items: Item[]): GameState {
  return {
    map: { width: 8, height: 8, tiles: [], spawnPoints: [] },
    players: [],
    bombs: [],
    explosions: [],
    items,
    status: 'playing',
  }
}

/** État sans bonus, dont `removedItems` dit pourquoi le bonus `item-1` (case 2,3) a disparu. */
function removed(reason: RemovedItem['reason'], id = 'item-1'): GameState {
  return { ...state(), removedItems: [{ id, position: { x: 2, y: 3 }, reason }] }
}

/** Rend `gameState` de `from` à `to` toutes les 10 ms et relève une valeur du sprite. */
function sample<T>(
  renderer: ItemRenderer,
  sceneMock: { time: { now: number } },
  from: number,
  to: number,
  gameState: GameState,
  read: () => T,
): T[] {
  const values: T[] = []
  for (let now = from; now < to; now += 10) {
    renderAt(renderer, sceneMock, now, gameState)
    values.push(read())
  }
  return values
}

/** Fait avancer l'horloge de la scène et rend l'état, comme le fait update() à chaque frame. */
function renderAt(
  renderer: ItemRenderer,
  sceneMock: { time: { now: number } },
  now: number,
  gameState: GameState,
): void {
  sceneMock.time.now = now
  renderer.render(gameState)
}

function liveSprites(sprites: readonly SpriteMock[]): SpriteMock[] {
  return sprites.filter((sprite) => sprite.destroy.mock.calls.length === 0)
}

describe('ITEM_ICON_ROWS', () => {
  it('reads each icon on the row where items.mjs draws it, the vanish burst right after', () => {
    const byRow = Object.entries(ITEM_ICON_ROWS).sort(([, a], [, b]) => a - b)

    expect(byRow.map(([icon]) => icon)).toEqual(ITEM_ICON_ORDER)
    expect(byRow.map(([, row]) => row)).toEqual(ITEM_ICON_ORDER.map((_, index) => index))
    expect(VANISH_FIRST_FRAME).toBe(ITEM_ICON_ORDER.length * SHEET_COLUMNS)
  })
})

describe('itemIcon', () => {
  it('maps the heart and every stat of the Bombs/Objects catalogue to its icon', () => {
    const boost = (effect: Effect) => itemIcon({ itemType: 'boost', effect })

    expect(itemIcon({ itemType: 'heart', effect: { stat: 'health', value: 1 } })).toBe('heart')
    expect(boost({ stat: 'health', value: 1 })).toBe('heart')
    expect(boost({ stat: 'bombCapacity', value: 1 })).toBe('bombCapacity')
    expect(boost({ stat: 'bombRange', value: 1 })).toBe('bombRange')
    expect(boost({ stat: 'speed', value: 1 })).toBe('speed')
    expect(boost({ stat: 'shield', value: 1 })).toBe('shield')
    expect(boost({ stat: 'ability', value: 'canKickBombs' })).toBe('kick')
    expect(boost({ stat: 'ability', value: 'canPassDestructible' })).toBe('wallPass')
  })

  it('falls back to the unknown icon for abilities or stats it cannot draw yet', () => {
    expect(
      itemIcon({ itemType: 'boost', effect: { stat: 'ability', value: 'canRemoteDetonate' } }),
    ).toBe('unknown')
    expect(
      itemIcon({
        itemType: 'boost',
        effect: { stat: 'teleport', value: 1 } as unknown as Effect,
      }),
    ).toBe('unknown')
  })
})

describe('preloadItemTexture', () => {
  it('loads the sheet as 32 px frames only when the texture is missing', () => {
    const missing = createSceneMock({ textureLoaded: false })
    preloadItemTexture(missing.scene)
    expect(missing.sceneMock.load.spritesheet).toHaveBeenCalledWith(
      ITEM_TEXTURE_KEY,
      ITEM_ASSET_PATH,
      { frameWidth: 32, frameHeight: 32 },
    )

    const loaded = createSceneMock()
    preloadItemTexture(loaded.scene)
    expect(loaded.sceneMock.load.spritesheet).not.toHaveBeenCalled()
  })
})

describe('ItemRenderer', () => {
  it('displays the pixel-art sheet without smoothing', () => {
    const { scene, texture } = createSceneMock()

    new ItemRenderer(scene)

    // 1 = Phaser.Textures.FilterMode.NEAREST
    expect(texture.setFilter).toHaveBeenCalledWith(1)
  })

  it('creates one token per item, centred on its tile, with the icon of its effect', () => {
    const { scene, sceneMock, sprites } = createSceneMock()
    const renderer = new ItemRenderer(scene)

    renderAt(
      renderer,
      sceneMock,
      0,
      state(
        item({ id: 'heart', position: { x: 1, y: 1 }, itemType: 'heart', effect: { stat: 'health', value: 1 } }),
        item({ id: 'range', position: { x: 4, y: 2 }, effect: { stat: 'bombRange', value: 1 } }),
      ),
    )

    expect(sprites).toHaveLength(2)
    expect(sceneMock.add.sprite).toHaveBeenNthCalledWith(
      1,
      1.5 * TILE_SIZE,
      1.5 * TILE_SIZE,
      ITEM_TEXTURE_KEY,
      ITEM_ICON_ROWS.heart * SHEET_COLUMNS,
    )
    expect(sceneMock.add.sprite).toHaveBeenNthCalledWith(
      2,
      4.5 * TILE_SIZE,
      2.5 * TILE_SIZE,
      ITEM_TEXTURE_KEY,
      ITEM_ICON_ROWS.bombRange * SHEET_COLUMNS,
    )
    for (const sprite of sprites) {
      expect(sprite.setDepth).toHaveBeenCalledWith(4)
      expect(sprite.setDisplaySize).toHaveBeenCalledWith(TILE_SIZE, TILE_SIZE)
    }
  })

  it('draws the wall-pass bonus with its own token, not the unknown one', () => {
    const { scene, sceneMock } = createSceneMock()
    const renderer = new ItemRenderer(scene)

    renderAt(
      renderer,
      sceneMock,
      0,
      state(item({ id: 'wall-pass', effect: { stat: 'ability', value: 'canPassDestructible' } })),
    )

    expect(sceneMock.add.sprite).toHaveBeenCalledWith(
      expect.any(Number),
      expect.any(Number),
      ITEM_TEXTURE_KEY,
      WALL_PASS_FIRST_FRAME,
    )
  })

  it('keeps one sprite per item across renders and ignores states without items', () => {
    const { scene, sceneMock, sprites } = createSceneMock()
    const renderer = new ItemRenderer(scene)

    renderAt(renderer, sceneMock, 0, state(item()))
    renderAt(renderer, sceneMock, 16, state(item()))
    expect(sprites).toHaveLength(1)

    const withoutItems = createSceneMock()
    const emptyRenderer = new ItemRenderer(withoutItems.scene)
    renderAt(emptyRenderer, withoutItems.sceneMock, 0, { ...state(), items: undefined })
    expect(withoutItems.sprites).toHaveLength(0)
  })

  it('pops in when the item appears, then settles at its normal size', () => {
    const { scene, sceneMock, sprites } = createSceneMock()
    const renderer = new ItemRenderer(scene)

    renderAt(renderer, sceneMock, 0, state(item()))
    const [sprite] = sprites
    expect(sprite.scaleX).toBeCloseTo(2 * 0.3)

    renderAt(renderer, sceneMock, 140, state(item()))
    expect(sprite.scaleX).toBeGreaterThan(2)

    renderAt(renderer, sceneMock, 240, state(item()))
    expect(sprite.scaleX).toBe(2)
    expect(sprite.scaleY).toBe(2)
  })

  it('floats by one sheet pixel and plays the three shine frames periodically', () => {
    const { scene, sceneMock, sprites } = createSceneMock()
    const renderer = new ItemRenderer(scene)
    const centreY = 3.5 * TILE_SIZE
    const offsets = new Set<number>()
    const frames = new Set<number | string>()

    for (let now = 0; now <= 2600; now += 10) {
      renderAt(renderer, sceneMock, now, state(item()))
      offsets.add(sprites[0].y - centreY)
      frames.add(sprites[0].frame)
    }

    expect([...offsets].sort((a, b) => a - b)).toEqual([-2, 0, 2])
    const row = ITEM_ICON_ROWS.speed * SHEET_COLUMNS
    expect([...frames].sort()).toEqual([row, row + 1, row + 2, row + 3].sort())
  })

  it('blinks faster and faster once 60 % of the despawn timer has elapsed', () => {
    const { scene, sceneMock, sprites } = createSceneMock()
    const renderer = new ItemRenderer(scene, { despawnDuration: 10 })
    const alphasWithTimer = (despawnTimer: number, from: number) => {
      const alphas = new Set<number>()
      for (let now = from; now < from + 1000; now += 10) {
        renderAt(renderer, sceneMock, now, state(item({ despawnTimer })))
        alphas.add(sprites[0].alpha)
      }
      return alphas
    }

    expect(alphasWithTimer(10, 0)).toEqual(new Set([1]))
    expect(alphasWithTimer(5, 1000)).toEqual(new Set([1]))
    expect(alphasWithTimer(4, 2000)).toEqual(new Set([1, 0.35]))
  })

  it('never blinks an item that does not expire', () => {
    const { scene, sceneMock, sprites } = createSceneMock()
    const renderer = new ItemRenderer(scene)

    for (let now = 0; now <= 5000; now += 50) {
      renderAt(renderer, sceneMock, now, state(item()))
      expect(sprites[0].alpha).toBe(1)
    }
  })

  it('takes the lifetime from the central configuration, unless despawnDuration is given', () => {
    const alphasWith = (options?: ItemRendererOptions) => {
      const { scene, sceneMock, sprites } = createSceneMock()
      const renderer = new ItemRenderer(scene, options)
      const alphas = new Set<number>()
      for (let now = 0; now < 1000; now += 10) {
        renderAt(renderer, sceneMock, now, state(item({ despawnTimer: 3 })))
        alphas.add(sprites[0].alpha)
      }
      return alphas
    }

    // 3 ticks restants sur les 8 de la configuration simulée : 62,5 % de la durée
    // de vie écoulés, le bonus clignote.
    expect(alphasWith()).toEqual(new Set([1, 0.35]))
    // 3 ticks restants sur 4 : seulement 25 % écoulés, l'option l'emporte.
    expect(alphasWith({ despawnDuration: 4 })).toEqual(new Set([1]))

    config.ITEM_DESPAWN_TICKS = undefined
    try {
      // Durée de vie inconnue : pas de clignotement, même avec un despawnTimer.
      expect(alphasWith()).toEqual(new Set([1]))
    } finally {
      config.ITEM_DESPAWN_TICKS = SIMULATED_DESPAWN_TICKS
    }
  })

  it('replaces a disappearing item by a short burst on its tile, then removes it', () => {
    const { scene, sceneMock, sprites } = createSceneMock()
    const renderer = new ItemRenderer(scene)

    renderAt(renderer, sceneMock, 0, state(item()))
    const [token] = sprites
    renderAt(renderer, sceneMock, 300, state())

    expect(token.destroy).toHaveBeenCalledTimes(1)
    expect(sprites).toHaveLength(2)
    const burst = sprites[1]
    expect(burst.x).toBe(2.5 * TILE_SIZE)
    expect(burst.y).toBe(3.5 * TILE_SIZE)
    expect(burst.frame).toBe(VANISH_FIRST_FRAME)

    const burstFrames: Array<number | string> = []
    for (let now = 300; now < 300 + 4 * 70; now += 70) {
      renderAt(renderer, sceneMock, now, state())
      burstFrames.push(burst.frame)
    }
    expect(burstFrames).toEqual([0, 1, 2, 3].map((step) => VANISH_FIRST_FRAME + step))

    renderAt(renderer, sceneMock, 300 + 4 * 70, state())
    expect(burst.destroy).toHaveBeenCalledTimes(1)
    expect(liveSprites(sprites)).toHaveLength(0)
  })

  it('makes a picked-up item jump up and fade, without the generic burst', () => {
    const { scene, sceneMock, sprites } = createSceneMock()
    const renderer = new ItemRenderer(scene)
    const centreY = 3.5 * TILE_SIZE

    renderAt(renderer, sceneMock, 1000, state(item()))
    const [token] = sprites
    const baseScale = token.scaleX
    const ys = sample(renderer, sceneMock, 1000, 1000 + ITEM_DEPARTURE_MS.picked, removed('picked'), () => token.y)

    expect(sprites).toHaveLength(1)
    expect(token.destroy).not.toHaveBeenCalled()
    expect(ys.at(-1)!).toBeLessThan(centreY - TILE_SIZE / 4)
    expect(ys).toEqual([...ys].sort((a, b) => b - a))
    expect(token.scaleX).toBeGreaterThan(baseScale)
    expect(token.alpha).toBeLessThan(0.2)

    // La liste removedItems peut survivre à l'état suivant : la fin de l'effet ne dépend pas d'elle.
    renderAt(renderer, sceneMock, 1000 + ITEM_DEPARTURE_MS.picked, state())
    expect(token.destroy).toHaveBeenCalledOnce()
    expect(liveSprites(sprites)).toHaveLength(0)
  })

  it('plays a removal once, even when the same state is rendered twice', () => {
    const { scene, sceneMock, sprites } = createSceneMock()
    const renderer = new ItemRenderer(scene)

    renderAt(renderer, sceneMock, 0, state(item()))
    const [token] = sprites
    // GameScene rend l'état à sa réception, puis de nouveau à la frame suivante.
    renderAt(renderer, sceneMock, 10, removed('picked'))
    renderAt(renderer, sceneMock, 10, removed('picked'))

    expect(sprites).toHaveLength(1)
    expect(token.destroy).not.toHaveBeenCalled()
    renderAt(renderer, sceneMock, 10 + ITEM_DEPARTURE_MS.picked, removed('picked'))
    expect(token.destroy).toHaveBeenCalledOnce()
    expect(sprites).toHaveLength(1)
  })

  it('reads the time from the `now` option: a pause keeps a pickup halfway through', () => {
    const { scene, sceneMock, sprites } = createSceneMock()
    const clock = new RenderClock()
    const renderer = new ItemRenderer(scene, { now: () => clock.now(sceneMock.time.now) })
    const half = ITEM_DEPARTURE_MS.picked / 2

    renderAt(renderer, sceneMock, 0, state(item()))
    const [token] = sprites
    renderAt(renderer, sceneMock, 0, removed('picked'))
    renderAt(renderer, sceneMock, half, state())
    const halfway = { y: token.y, alpha: token.alpha }

    clock.pause(half)
    clock.resume(half + 5000)
    renderAt(renderer, sceneMock, half + 5000, state())

    expect(token.destroy).not.toHaveBeenCalled()
    expect({ y: token.y, alpha: token.alpha }).toEqual(halfway)
    expect(halfway.alpha).toBeCloseTo(0.5)
  })

  it('chars a burned item: it darkens and burns away on its tile', () => {
    const { scene, sceneMock, sprites } = createSceneMock()
    const renderer = new ItemRenderer(scene)

    renderAt(renderer, sceneMock, 0, state(item()))
    const [token] = sprites
    const baseScaleY = token.scaleY
    const tints = sample(renderer, sceneMock, 0, ITEM_DEPARTURE_MS.burned, removed('burned'), () => token.tint)
    const brightness = (tint: number) => ((tint >> 16) & 0xff) + ((tint >> 8) & 0xff) + (tint & 0xff)

    expect(sprites).toHaveLength(1)
    expect(brightness(tints.at(-1)!)).toBeLessThan(brightness(0xffffff) / 4)
    expect(tints.map(brightness)).toEqual([...tints.map(brightness)].sort((a, b) => b - a))
    expect(token.scaleY).toBeLessThan(baseScaleY)
    expect(token.x).toBe(2.5 * TILE_SIZE)

    renderAt(renderer, sceneMock, ITEM_DEPARTURE_MS.burned, removed('burned'))
    expect(token.destroy).toHaveBeenCalledOnce()
  })

  it('blinks an expired item, then fades it out', () => {
    const { scene, sceneMock, sprites } = createSceneMock()
    const renderer = new ItemRenderer(scene)

    renderAt(renderer, sceneMock, 0, state(item()))
    const [token] = sprites
    const alphas = sample(renderer, sceneMock, 0, ITEM_DEPARTURE_MS.expired, removed('expired'), () => token.alpha)
    const half = alphas.slice(0, alphas.length / 2)

    expect(sprites).toHaveLength(1)
    expect(token.tint).toBe(0xffffff)
    // Clignotement : l'opacité remonte au moins une fois après être descendue.
    expect(half.some((alpha, i) => i > 0 && alpha > half[i - 1])).toBe(true)
    expect(Math.min(...half)).toBeLessThan(0.5)
    expect(alphas.at(-1)!).toBeLessThan(0.2)

    renderAt(renderer, sceneMock, ITEM_DEPARTURE_MS.expired, state())
    expect(token.destroy).toHaveBeenCalledOnce()
  })

  it('falls back to the generic burst when the reason is missing or unknown', () => {
    for (const gameState of [
      { ...state(), removedItems: [] },
      removed('picked', 'another-item'),
      { ...state(), removedItems: [{ id: 'item-1', position: { x: 2, y: 3 }, reason: 'eaten' }] } as unknown as GameState,
    ]) {
      const { scene, sceneMock, sprites } = createSceneMock()
      const renderer = new ItemRenderer(scene)

      renderAt(renderer, sceneMock, 0, state(item()))
      renderAt(renderer, sceneMock, 100, gameState)

      expect(sprites[0].destroy).toHaveBeenCalledOnce()
      expect(sprites[1].frame).toBe(VANISH_FIRST_FRAME)
    }
  })

  it('ignores removed items it never displayed', () => {
    const { scene, sceneMock, sprites } = createSceneMock()
    const renderer = new ItemRenderer(scene)

    renderAt(renderer, sceneMock, 0, removed('picked'))

    expect(sprites).toHaveLength(0)
  })

  it('destroys the items still leaving on destroy()', () => {
    const { scene, sceneMock, sprites } = createSceneMock()
    const renderer = new ItemRenderer(scene)

    renderAt(renderer, sceneMock, 0, state(item()))
    renderAt(renderer, sceneMock, 50, removed('burned'))
    renderer.destroy()

    expect(liveSprites(sprites)).toHaveLength(0)
  })

  it('destroys every token and burst on destroy()', () => {
    const { scene, sceneMock, sprites } = createSceneMock()
    const renderer = new ItemRenderer(scene)

    renderAt(renderer, sceneMock, 0, state(item({ id: 'a' }), item({ id: 'b', position: { x: 5, y: 5 } })))
    renderAt(renderer, sceneMock, 100, state(item({ id: 'a' })))
    expect(liveSprites(sprites)).toHaveLength(2)

    renderer.destroy()

    expect(liveSprites(sprites)).toHaveLength(0)
  })
})
