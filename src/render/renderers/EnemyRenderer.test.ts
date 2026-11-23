import type Phaser from 'phaser'
import { describe, expect, it, vi } from 'vitest'
import { TileType } from '../../../types/Map'
import type { Position } from '../../../types/Position'
import {
  ENEMY_ASSET_PATH,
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

describe('enemyLook', () => {
  it('maps each enemy type to its look, and anything else to the generic one', () => {
    for (const type of ['slime', 'ghost', 'tracker', 'bomber', 'sprinter', 'gardien'] as const) {
      expect(enemyLook(type)).toBe(type)
    }
    expect(enemyLook('titan')).toBe('unknown')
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

  it('puts the tracker on alert when a living player comes within three cells', () => {
    const tracker = enemy({ type: 'tracker', position: { x: 5, y: 5 } })
    const columnWith = (players: EnemyRenderState['players'], alertRange?: number) => {
      const { sprites, renderAt } = createRenderer({ alertRange })
      renderAt(0, { enemies: [tracker], players })
      return columnOf(sprites[0], 'tracker')
    }

    expect(ACTION_COLUMNS).toContain(columnWith([{ position: { x: 5, y: 2 }, alive: true }]))
    expect(IDLE_COLUMNS).toContain(columnWith([{ position: { x: 5, y: 1 }, alive: true }]))
    expect(IDLE_COLUMNS).toContain(columnWith([{ position: { x: 5, y: 4 }, alive: false }]))
    expect(IDLE_COLUMNS).toContain(columnWith([{ position: { x: 5, y: 4 }, alive: true }], 0))
  })

  it('makes the gardien raise its shield when a player comes within two cells', () => {
    const gardien = enemy({ type: 'gardien', position: { x: 5, y: 5 } })
    const columnWith = (player: Position) => {
      const { sprites, renderAt } = createRenderer()
      renderAt(0, { enemies: [gardien], players: [{ position: player, alive: true }] })
      return columnOf(sprites[0], 'gardien')
    }

    expect(ACTION_COLUMNS).toContain(columnWith({ x: 6, y: 6 }))
    expect(IDLE_COLUMNS).toContain(columnWith({ x: 8, y: 5 }))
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

  it('reads the enemies through selectEnemies when they come from another field', () => {
    const { sprites, renderAt } = createRenderer({
      selectEnemies: (state) =>
        ((state as { monsters?: RenderableEnemy[] }).monsters ?? []).filter((m) => m.alive),
    })

    renderAt(0, { monsters: [enemy({ type: 'ghost' })] } as EnemyRenderState)

    expect(sprites).toHaveLength(1)
    expect(columnOf(sprites[0], 'ghost')).toBeLessThan(SHEET_COLUMNS)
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
