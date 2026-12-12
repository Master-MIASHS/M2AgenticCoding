import type Phaser from 'phaser'
import { describe, expect, it, vi } from 'vitest'
import { TileType } from '../../../types/Map'
import type { Position } from '../../../types/Position'
import { ENEMY_VARIANT_TYPES, ENEMY_VARIANTS } from '../sprites/enemyRows.mjs'
import {
  ENEMY_ASSET_PATH,
  ENEMY_HIT_BLINK_MS,
  ENEMY_FRAME_SIZE,
  ENEMY_ROWS,
  ENEMY_TEXTURE_KEY,
  EnemyRenderer,
  enemyLook,
  preloadEnemyTexture,
  type EnemyRenderState,
  type RenderableEnemy,
} from './EnemyRenderer'

/** Disposition de public/assets/enemies.png (voir src/render/sprites/enemies.mjs). */
const SHEET_COLUMNS = 8
const IDLE_COLUMNS = [0, 1]
const MOVE_COLUMNS = [2, 3, 4, 5]
const ACTION_COLUMNS = [6, 7]
const POOF_ROW = 7
/** Premières lignes des variantes : adaptative (8 à 13), puis RL (14 à 19). */
const VARIANT_FIRST_ROW = { adaptative: 8, rl: 14 } as const
const BASE_TYPES = ['slime', 'ghost', 'tracker', 'bomber', 'sprinter', 'gardien'] as const
const TILE_SIZE = 64

interface SpriteMock {
  x: number
  y: number
  frame: number | string
  alpha: number
  flipX: boolean
  setDepth: ReturnType<typeof vi.fn>
  setDisplaySize: ReturnType<typeof vi.fn>
  setPosition: ReturnType<typeof vi.fn>
  setFrame: ReturnType<typeof vi.fn>
  setAlpha: ReturnType<typeof vi.fn>
  setFlipX: ReturnType<typeof vi.fn>
  destroy: ReturnType<typeof vi.fn>
}

function createSpriteMock(x: number, y: number, frame: number | string): SpriteMock {
  const sprite = {
    x,
    y,
    frame,
    alpha: 1,
    flipX: false,
    setDepth: vi.fn(),
    setDisplaySize: vi.fn(),
    setPosition: vi.fn((newX: number, newY: number) => {
      sprite.x = newX
      sprite.y = newY
      return sprite
    }),
    setFrame: vi.fn((newFrame: number | string) => {
      sprite.frame = newFrame
      return sprite
    }),
    setAlpha: vi.fn((alpha: number) => {
      sprite.alpha = alpha
      return sprite
    }),
    setFlipX: vi.fn((flip: boolean) => {
      sprite.flipX = flip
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

function enemy(overrides: Partial<RenderableEnemy> = {}): RenderableEnemy {
  return { id: 'enemy-1', type: 'slime', position: { x: 2, y: 3 }, alive: true, ...overrides }
}

function createRenderer(options: ConstructorParameters<typeof EnemyRenderer>[1] = {}) {
  const mocks = createSceneMock()
  const renderer = new EnemyRenderer(mocks.scene, options)

  /** Fait avancer l'horloge de la scène et rend l'état, comme le fait update() à chaque frame. */
  const renderAt = (now: number, state: EnemyRenderState) => {
    mocks.sceneMock.time.now = now
    renderer.render(state)
  }

  return { ...mocks, renderer, renderAt }
}

function center(cell: Position) {
  return { x: (cell.x + 0.5) * TILE_SIZE, y: (cell.y + 0.5) * TILE_SIZE }
}

function columnOf(sprite: SpriteMock, look: keyof typeof ENEMY_ROWS) {
  return Number(sprite.frame) - ENEMY_ROWS[look] * SHEET_COLUMNS
}

function rowOf(sprite: SpriteMock) {
  return Math.floor(Number(sprite.frame) / SHEET_COLUMNS)
}

function variantColumnOf(sprite: SpriteMock, row: number) {
  return Number(sprite.frame) - row * SHEET_COLUMNS
}

describe('enemyLook', () => {
  it('maps each enemy type to its look, and anything else to the generic one', () => {
    for (const type of ['slime', 'ghost', 'tracker', 'bomber', 'sprinter', 'gardien'] as const) {
      expect(enemyLook(type)).toBe(type)
    }
    expect(enemyLook('adaptive-ghost')).toBe('ghost')
    expect(enemyLook('rl-tracker')).toBe('tracker')
    expect(enemyLook('titan')).toBe('unknown')
    expect(enemyLook('rl-titan')).toBe('unknown')
    expect(enemyLook('toString')).toBe('unknown')
  })
})

describe('preloadEnemyTexture', () => {
  it('loads the sheet as 32 px frames only when the texture is missing', () => {
    const missing = createSceneMock({ textureLoaded: false })
    preloadEnemyTexture(missing.scene)
    expect(missing.sceneMock.load.spritesheet).toHaveBeenCalledWith(
      ENEMY_TEXTURE_KEY,
      ENEMY_ASSET_PATH,
      { frameWidth: ENEMY_FRAME_SIZE, frameHeight: ENEMY_FRAME_SIZE },
    )

    const loaded = createSceneMock()
    preloadEnemyTexture(loaded.scene)
    expect(loaded.sceneMock.load.spritesheet).not.toHaveBeenCalled()
  })
})

describe('EnemyRenderer', () => {
  it('displays the pixel-art sheet without smoothing', () => {
    const { texture } = createRenderer()

    // 1 = Phaser.Textures.FilterMode.NEAREST
    expect(texture.setFilter).toHaveBeenCalledWith(1)
  })

  it('draws nothing, without failing, when the state has no enemies', () => {
    const { sprites, renderAt } = createRenderer()

    renderAt(0, {})
    renderAt(16, { enemies: [] })

    expect(sprites).toHaveLength(0)
  })

  it('creates one sprite per enemy, centred on its cell, with the look of its type', () => {
    const { sceneMock, sprites, renderAt } = createRenderer()
    const enemies = [
      enemy({ id: 'a', type: 'slime', position: { x: 1, y: 1 } }),
      enemy({ id: 'b', type: 'ghost', position: { x: 4, y: 2 } }),
      enemy({ id: 'c', type: 'titan', position: { x: 6, y: 5 } }),
    ]

    renderAt(0, { enemies })
    renderAt(16, { enemies })

    expect(sceneMock.add.sprite.mock.calls).toEqual([
      [1.5 * TILE_SIZE, 1.5 * TILE_SIZE, ENEMY_TEXTURE_KEY, ENEMY_ROWS.slime * SHEET_COLUMNS],
      [4.5 * TILE_SIZE, 2.5 * TILE_SIZE, ENEMY_TEXTURE_KEY, ENEMY_ROWS.ghost * SHEET_COLUMNS],
      [6.5 * TILE_SIZE, 5.5 * TILE_SIZE, ENEMY_TEXTURE_KEY, ENEMY_ROWS.unknown * SHEET_COLUMNS],
    ])
    for (const sprite of sprites) {
      // Au-dessus des bombes (5), sous les explosions (6).
      expect(sprite.setDepth).toHaveBeenCalledWith(5.5)
      expect(sprite.setDisplaySize).toHaveBeenCalledWith(TILE_SIZE, TILE_SIZE)
    }
  })

  it('glides from one cell to the next instead of jumping', () => {
    const { sprites, renderAt } = createRenderer()

    renderAt(0, { enemies: [enemy()] })
    renderAt(1000, { enemies: [enemy({ position: { x: 3, y: 3 } })] })
    expect(sprites[0].x).toBe(center({ x: 2, y: 3 }).x)

    // Rythme encore inconnu : le premier glissement dure 400 ms.
    renderAt(1200, { enemies: [enemy({ position: { x: 3, y: 3 } })] })
    expect(sprites[0].x).toBe(3 * TILE_SIZE)

    renderAt(1400, { enemies: [enemy({ position: { x: 3, y: 3 } })] })
    expect(sprites[0].x).toBe(center({ x: 3, y: 3 }).x)
    expect(sprites[0].y).toBe(center({ x: 3, y: 3 }).y)
  })

  it('paces each glide on the rhythm observed between two moves', () => {
    const { sprites, renderAt } = createRenderer()
    const at = (x: number) => ({ enemies: [enemy({ position: { x, y: 3 } })] })

    renderAt(0, at(2))
    renderAt(1000, at(3))
    renderAt(1500, at(4))

    // Un déplacement toutes les 500 ms : le glissement dure 90 % de l'intervalle, 450 ms.
    renderAt(1725, at(4))
    expect(sprites[0].x).toBe(4 * TILE_SIZE)
    renderAt(1950, at(4))
    expect(sprites[0].x).toBe(center({ x: 4, y: 3 }).x)
  })

  it('snaps an enemy that jumps too far to be glided', () => {
    const { sprites, renderAt } = createRenderer()

    renderAt(0, { enemies: [enemy()] })
    renderAt(1000, { enemies: [enemy({ position: { x: 8, y: 3 } })] })

    expect(sprites[0].x).toBe(center({ x: 8, y: 3 }).x)
  })

  it('faces the way it walks, and keeps its facing on vertical moves', () => {
    const { sprites, renderAt } = createRenderer()
    const at = (x: number, y: number) => ({ enemies: [enemy({ position: { x, y } })] })

    renderAt(0, at(2, 3))
    renderAt(1000, at(1, 3))
    expect(sprites[0].flipX).toBe(true)

    renderAt(2000, at(1, 4))
    expect(sprites[0].flipX).toBe(true)

    renderAt(3000, at(2, 4))
    expect(sprites[0].flipX).toBe(false)
  })

  it('walks through the move frames while gliding, then breathes in the idle frames', () => {
    const { sprites, renderAt } = createRenderer()
    const moving = { enemies: [enemy({ type: 'tracker', position: { x: 3, y: 3 } })] }

    renderAt(0, { enemies: [enemy({ type: 'tracker' })] })
    const walk = [1000, 1100, 1200, 1300].map((now) => {
      renderAt(now, moving)
      return columnOf(sprites[0], 'tracker')
    })
    expect(walk).toEqual(MOVE_COLUMNS)

    const idle = new Set<number>()
    for (let now = 1400; now < 3000; now += 50) {
      renderAt(now, moving)
      idle.add(columnOf(sprites[0], 'tracker'))
    }
    expect([...idle].sort()).toEqual(IDLE_COLUMNS)
  })

  it('splats the slime when it lands at the end of a hop', () => {
    const { sprites, renderAt } = createRenderer()
    const landed = { enemies: [enemy({ position: { x: 3, y: 3 } })] }

    renderAt(0, { enemies: [enemy()] })
    renderAt(1000, landed)
    const columns = [1400, 1540, 1680].map((now) => {
      renderAt(now, landed)
      return columnOf(sprites[0], 'slime')
    })

    expect(columns.slice(0, 2)).toEqual(ACTION_COLUMNS)
    expect(IDLE_COLUMNS).toContain(columns[2])
  })

  it('makes the bomber throw when one of its own bombs appears', () => {
    const { sprites, renderAt } = createRenderer()
    const bomber = enemy({ id: 'enemy-bomber-1', type: 'bomber' })
    const slime = enemy({ id: 'enemy-slime-1', type: 'slime', position: { x: 6, y: 6 } })
    const enemies = [bomber, slime]

    renderAt(0, { enemies, bombs: [{ id: 'b0', ownerId: 'p1' }] })
    expect(IDLE_COLUMNS).toContain(columnOf(sprites[0], 'bomber'))

    const bombs = [
      { id: 'b0', ownerId: 'p1' },
      { id: 'b1', ownerId: 'enemy-bomber-1' },
      // Une bombe attribuée à un autre type d'ennemi ne déclenche aucun lancer.
      { id: 'b2', ownerId: 'enemy-slime-1' },
    ]
    renderAt(100, { enemies, bombs })
    expect(columnOf(sprites[0], 'bomber')).toBe(ACTION_COLUMNS[0])
    expect(IDLE_COLUMNS).toContain(columnOf(sprites[1], 'slime'))
    renderAt(240, { enemies, bombs })
    expect(columnOf(sprites[0], 'bomber')).toBe(ACTION_COLUMNS[1])
    renderAt(400, { enemies, bombs })
    expect(IDLE_COLUMNS).toContain(columnOf(sprites[0], 'bomber'))
  })

  it('makes the ghost translucent while it crosses a destructible wall', () => {
    const { sprites, renderAt } = createRenderer()
    const tiles = [
      [TileType.FLOOR, TileType.FLOOR],
      [TileType.FLOOR, TileType.WALL_DESTRUCTIBLE],
    ]
    const at = (x: number, y: number) => ({
      enemies: [enemy({ type: 'ghost', position: { x, y } })],
      map: { tiles },
    })

    renderAt(0, at(0, 1))
    expect(sprites[0].alpha).toBe(1)

    // Il glisse vers le mur en 400 ms : opaque tant qu'il ne le chevauche pas encore.
    renderAt(1000, at(1, 1))
    renderAt(1100, at(1, 1))
    expect(sprites[0].alpha).toBe(1)

    renderAt(1400, at(1, 1))
    expect(sprites[0].alpha).toBe(0.6)
    expect(ACTION_COLUMNS).toContain(columnOf(sprites[0], 'ghost'))
  })

  it('puts the tracker on alert when a living player is within four cells, where the bot speeds up', () => {
    const tracker = enemy({ type: 'tracker', position: { x: 5, y: 5 } })
    const columnWith = (players: EnemyRenderState['players'], alertRange?: number) => {
      const { sprites, renderAt } = createRenderer({ alertRange })
      renderAt(0, { enemies: [tracker], players })
      return columnOf(sprites[0], 'tracker')
    }

    // Même seuil que SPEED_BOOST_THRESHOLD dans src/bots/strategies/trackerBot.ts.
    expect(ACTION_COLUMNS).toContain(columnWith([{ position: { x: 5, y: 1 }, alive: true }]))
    expect(IDLE_COLUMNS).toContain(columnWith([{ position: { x: 5, y: 0 }, alive: true }]))
    expect(IDLE_COLUMNS).toContain(columnWith([{ position: { x: 5, y: 4 }, alive: false }]))
    expect(IDLE_COLUMNS).toContain(columnWith([{ position: { x: 5, y: 4 }, alive: true }], 0))
  })

  it('never shows the gardien guarding: its shield is always up in the bot', () => {
    const { sprites, renderAt } = createRenderer()
    const gardien = enemy({ type: 'gardien', position: { x: 5, y: 5 } })

    renderAt(0, { enemies: [gardien], players: [{ position: { x: 6, y: 5 }, alive: true }] })

    // Ses frames de garde attendent que l'état expose celui du bouclier (#193).
    expect(IDLE_COLUMNS).toContain(columnOf(sprites[0], 'gardien'))
  })

  it('makes the sprinter dash when it crosses two cells at once', () => {
    const columnAfterMoving = (cells: number) => {
      const { sprites, renderAt } = createRenderer()
      renderAt(0, { enemies: [enemy({ type: 'sprinter' })] })
      renderAt(1000, { enemies: [enemy({ type: 'sprinter', position: { x: 2 + cells, y: 3 } })] })
      renderAt(1100, { enemies: [enemy({ type: 'sprinter', position: { x: 2 + cells, y: 3 } })] })
      return columnOf(sprites[0], 'sprinter')
    }

    expect(ACTION_COLUMNS).toContain(columnAfterMoving(2))
    expect(MOVE_COLUMNS).toContain(columnAfterMoving(1))
  })

  it('vanishes in a puff when it dies, then destroys its sprite', () => {
    const { sceneMock, sprites, renderAt } = createRenderer()
    const dead = { enemies: [enemy({ alive: false })] }

    renderAt(0, { enemies: [enemy()] })
    const puff = [100, 190, 280, 370, 460].map((now) => {
      renderAt(now, dead)
      return Number(sprites[0].frame) - POOF_ROW * SHEET_COLUMNS
    })
    expect(puff).toEqual([0, 1, 2, 3, 4])
    expect(sprites[0].destroy).not.toHaveBeenCalled()

    renderAt(550, dead)
    renderAt(600, dead)
    expect(sprites[0].destroy).toHaveBeenCalledOnce()
    // Toujours mort dans l'état : il n'est pas recréé.
    expect(sceneMock.add.sprite).toHaveBeenCalledOnce()
  })

  it('also vanishes when it leaves the state, and can come back later', () => {
    const { sceneMock, sprites, renderAt } = createRenderer()

    renderAt(0, { enemies: [enemy()] })
    renderAt(100, { enemies: [] })
    expect(Number(sprites[0].frame)).toBe(POOF_ROW * SHEET_COLUMNS)

    renderAt(600, { enemies: [] })
    expect(sprites[0].destroy).toHaveBeenCalledOnce()

    renderAt(700, { enemies: [enemy()] })
    expect(sceneMock.add.sprite).toHaveBeenCalledTimes(2)
  })

  it('destroys every sprite on destroy()', () => {
    const { renderer, sprites, renderAt } = createRenderer()

    renderAt(0, { enemies: [enemy({ id: 'a' }), enemy({ id: 'b', position: { x: 5, y: 5 } })] })
    renderer.destroy()

    expect(sprites).toHaveLength(2)
    for (const sprite of sprites) {
      expect(sprite.destroy).toHaveBeenCalledOnce()
    }
  })
})

describe('EnemyRenderer variants', () => {
  it('reads each variant on the rows where enemies.mjs draws them, after the puff', () => {
    expect(ENEMY_VARIANTS).toEqual(['adaptative', 'rl'])
    expect(ENEMY_VARIANT_TYPES).toEqual([...BASE_TYPES])
  })

  it('shows each of the 6 types in each of the 3 variants on its own row', () => {
    for (const [index, base] of BASE_TYPES.entries()) {
      for (const variant of [undefined, 'adaptative', 'rl'] as const) {
        const { sprites, renderAt } = createRenderer()
        const type = variant === undefined ? base : `${variant === 'rl' ? 'rl' : 'adaptive'}-${base}`
        renderAt(0, { enemies: [enemy({ type, variant })] })
        renderAt(16, { enemies: [enemy({ type, variant })] })

        const expectedRow =
          variant === undefined ? ENEMY_ROWS[base] : VARIANT_FIRST_ROW[variant] + index
        expect(rowOf(sprites[0]), `${type} (${variant ?? 'base'})`).toBe(expectedRow)
      }
    }
  })

  it('no longer shows an adaptive ghost as the generic "?"', () => {
    const { sprites, renderAt } = createRenderer()

    renderAt(0, { enemies: [enemy({ type: 'adaptive-ghost', variant: 'adaptative' })] })

    expect(rowOf(sprites[0])).not.toBe(ENEMY_ROWS.unknown)
    expect(rowOf(sprites[0])).toBe(VARIANT_FIRST_ROW.adaptative + 1)
  })

  it('falls back on the key prefix when the variant field is missing', () => {
    const { sprites, renderAt } = createRenderer()

    renderAt(0, { enemies: [enemy({ type: 'rl-bomber' })] })

    expect(rowOf(sprites[0])).toBe(VARIANT_FIRST_ROW.rl + 3)
  })

  it('keeps the reactions of the base type: RL tracker on alert, adaptive ghost phasing', () => {
    const tracker = createRenderer()
    tracker.renderAt(0, {
      enemies: [enemy({ type: 'rl-tracker', variant: 'rl', position: { x: 5, y: 5 } })],
      players: [{ position: { x: 5, y: 3 }, alive: true }],
    })
    expect(ACTION_COLUMNS).toContain(variantColumnOf(tracker.sprites[0], VARIANT_FIRST_ROW.rl + 2))

    const ghost = createRenderer()
    ghost.renderAt(0, {
      enemies: [enemy({ type: 'adaptive-ghost', variant: 'adaptative', position: { x: 1, y: 1 } })],
      map: { tiles: [[TileType.FLOOR, TileType.FLOOR], [TileType.FLOOR, TileType.WALL_DESTRUCTIBLE]] },
    })
    expect(ghost.sprites[0].alpha).toBe(0.6)
    expect(ACTION_COLUMNS).toContain(
      variantColumnOf(ghost.sprites[0], VARIANT_FIRST_ROW.adaptative + 1),
    )
  })

  it('makes an adaptive bomber throw its own bombs', () => {
    const { sprites, renderAt } = createRenderer()
    const bomber = enemy({ id: 'e-b', type: 'adaptive-bomber', variant: 'adaptative' })

    renderAt(0, { enemies: [bomber] })
    renderAt(100, { enemies: [bomber], bombs: [{ id: 'b1', ownerId: 'e-b' }] })

    expect(variantColumnOf(sprites[0], VARIANT_FIRST_ROW.adaptative + 3)).toBe(ACTION_COLUMNS[0])
  })
})

describe('EnemyRenderer hit blink', () => {
  const withHp = (hp: number) => ({ enemies: [enemy({ stats: { hp } })] })

  it('blinks for ENEMY_HIT_BLINK_MS when its hp drops, then is opaque again', () => {
    expect(ENEMY_HIT_BLINK_MS).toBeGreaterThanOrEqual(400)
    expect(ENEMY_HIT_BLINK_MS).toBeLessThanOrEqual(800)
    const { sprites, renderAt } = createRenderer()

    renderAt(0, withHp(3))
    expect(sprites[0].alpha).toBe(1)

    renderAt(1000, withHp(2))
    const alphas = new Set<number>()
    for (let now = 1000; now < 1000 + ENEMY_HIT_BLINK_MS; now += 20) {
      renderAt(now, withHp(2))
      alphas.add(sprites[0].alpha)
    }
    expect(alphas.size).toBeGreaterThan(1)
    expect(Math.min(...alphas)).toBeLessThan(1)

    renderAt(1000 + ENEMY_HIT_BLINK_MS + 1, withHp(2))
    expect(sprites[0].alpha).toBe(1)
  })

  it('does not blink when it appears, or while its hp stays the same', () => {
    const { sprites, renderAt } = createRenderer()

    for (let now = 0; now < 800; now += 20) {
      renderAt(now, withHp(3))
      expect(sprites[0].alpha).toBe(1)
    }
  })
})
