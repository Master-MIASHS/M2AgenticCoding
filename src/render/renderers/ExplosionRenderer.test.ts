import type Phaser from 'phaser'
import { describe, expect, it, vi } from 'vitest'
import type { Explosion } from '../../../types/Explosion'
import { TileType, type GameMap } from '../../../types/Map'
import type { Position } from '../../../types/Position'
import {
  EXPLOSION_ASSET_PATH,
  EXPLOSION_TEXTURE_KEY,
  ExplosionRenderer,
  preloadExplosionTexture,
  type ExplosionRendererOptions,
} from './ExplosionRenderer'

/**
 * Disposition de public/assets/explosion.png : une ligne par segment (centre,
 * branche, extrémité), six colonnes par ligne (naissance, deux variantes de
 * pleine intensité, trois étapes de dissipation).
 */
const SHEET_COLUMNS = 6
const ARM_ROW = 1
const END_ROW = 2
const TILE_SIZE = 64
const CENTER = { x: 2, y: 2 }

interface SpriteMock {
  x: number
  y: number
  frame: number | string
  angle: number
  visible: boolean
  setDepth: ReturnType<typeof vi.fn>
  setDisplaySize: ReturnType<typeof vi.fn>
  setAngle: ReturnType<typeof vi.fn>
  setVisible: ReturnType<typeof vi.fn>
  setFrame: ReturnType<typeof vi.fn>
  destroy: ReturnType<typeof vi.fn>
}

function createSpriteMock(x: number, y: number, frame: number | string): SpriteMock {
  const sprite = {
    x,
    y,
    frame,
    angle: 0,
    visible: true,
    setDepth: vi.fn(),
    setDisplaySize: vi.fn(),
    setAngle: vi.fn((angle: number) => {
      sprite.angle = angle
      return sprite
    }),
    setVisible: vi.fn((visible: boolean) => {
      sprite.visible = visible
      return sprite
    }),
    setFrame: vi.fn((newFrame: number | string) => {
      sprite.frame = newFrame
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

function floorMap(walls: readonly Position[] = []): GameMap {
  const tiles = Array.from({ length: 5 }, () => Array.from({ length: 5 }, () => TileType.FLOOR))
  for (const wall of walls) {
    tiles[wall.y][wall.x] = TileType.WALL
  }
  return { width: 5, height: 5, tiles, spawnPoints: [] }
}

function explosion(overrides: Partial<Explosion> = {}): Explosion {
  return { id: 'explosion-1', position: CENTER, range: 2, cells: [CENTER], ...overrides }
}

function createRenderer(options: ExplosionRendererOptions = {}) {
  const mocks = createSceneMock()
  const renderer = new ExplosionRenderer(mocks.scene, options)

  /** Fait avancer l'horloge de la scène et rend l'état, comme le fait update() à chaque frame. */
  const renderAt = (now: number, explosions: Explosion[], map = floorMap()) => {
    mocks.sceneMock.time.now = now
    renderer.render({ explosions, map })
  }

  return { ...mocks, renderer, renderAt }
}

function spriteAt(sprites: readonly SpriteMock[], cell: Position): SpriteMock | undefined {
  return sprites.find(
    (sprite) => sprite.x === (cell.x + 0.5) * TILE_SIZE && sprite.y === (cell.y + 0.5) * TILE_SIZE,
  )
}

describe('preloadExplosionTexture', () => {
  it('loads the sheet as 32 px frames only when the texture is missing', () => {
    const missing = createSceneMock({ textureLoaded: false })
    preloadExplosionTexture(missing.scene)
    expect(missing.sceneMock.load.spritesheet).toHaveBeenCalledWith(
      EXPLOSION_TEXTURE_KEY,
      EXPLOSION_ASSET_PATH,
      { frameWidth: 32, frameHeight: 32 },
    )

    const loaded = createSceneMock()
    preloadExplosionTexture(loaded.scene)
    expect(loaded.sceneMock.load.spritesheet).not.toHaveBeenCalled()
  })
})

describe('ExplosionRenderer', () => {
  it('displays the pixel-art sheet without smoothing', () => {
    const { texture } = createRenderer()

    // 1 = Phaser.Textures.FilterMode.NEAREST
    expect(texture.setFilter).toHaveBeenCalledWith(1)
  })

  it('draws one oriented segment per tile listed in Explosion.cells', () => {
    const resolveCells = vi.fn(() => [])
    const { sceneMock, sprites, renderAt } = createRenderer({ resolveCells })

    renderAt(0, [explosion({ cells: [CENTER, { x: 3, y: 2 }, { x: 4, y: 2 }, { x: 2, y: 1 }] })])

    expect(resolveCells).not.toHaveBeenCalled()
    expect(sceneMock.add.sprite.mock.calls).toEqual([
      [2.5 * TILE_SIZE, 2.5 * TILE_SIZE, EXPLOSION_TEXTURE_KEY, 0],
      [3.5 * TILE_SIZE, 2.5 * TILE_SIZE, EXPLOSION_TEXTURE_KEY, ARM_ROW * SHEET_COLUMNS],
      [4.5 * TILE_SIZE, 2.5 * TILE_SIZE, EXPLOSION_TEXTURE_KEY, END_ROW * SHEET_COLUMNS],
      [2.5 * TILE_SIZE, 1.5 * TILE_SIZE, EXPLOSION_TEXTURE_KEY, END_ROW * SHEET_COLUMNS],
    ])
    expect(sprites.map(({ angle }) => angle)).toEqual([0, 0, 0, 270])
    for (const sprite of sprites) {
      expect(sprite.setDepth).toHaveBeenCalledWith(6)
      expect(sprite.setDisplaySize).toHaveBeenCalledWith(TILE_SIZE, TILE_SIZE)
    }
  })

  it('asks resolveCells for the tiles of an explosion without cells', () => {
    const resolveCells = vi.fn(() => [CENTER, { x: 2, y: 3 }])
    const { sprites, renderAt } = createRenderer({ resolveCells })
    const map = floorMap()
    const withoutCells = explosion({ cells: undefined })

    renderAt(0, [withoutCells], map)

    expect(resolveCells).toHaveBeenCalledWith(withoutCells, map)
    expect(sprites).toHaveLength(2)
  })

  it('follows the Core rule by default: no flame beyond a wall', () => {
    const { sprites, renderAt } = createRenderer()

    renderAt(0, [explosion({ cells: undefined, range: 1 })], floorMap([{ x: 3, y: 2 }]))

    expect(sprites).toHaveLength(4)
    expect(spriteAt(sprites, { x: 3, y: 2 })).toBeUndefined()
  })

  it('spreads from the centre to the ends, one tile every 35 ms', () => {
    const { sprites, renderAt } = createRenderer()
    const cells = [CENTER, { x: 3, y: 2 }, { x: 4, y: 2 }]
    const visibleAt = (now: number) => {
      renderAt(now, [explosion({ cells })])
      return cells.map((cell) => spriteAt(sprites, cell)?.visible)
    }

    expect(visibleAt(0)).toEqual([true, false, false])
    expect(visibleAt(35)).toEqual([true, true, false])
    expect(visibleAt(70)).toEqual([true, true, true])
  })

  it('flickers while the explosion stays in the state, then fades once it leaves', () => {
    const { sceneMock, sprites, renderAt } = createRenderer()
    const frames = [0, 90, 190, 290, 990].map((now) => {
      renderAt(now, [explosion()])
      return sprites[0].frame
    })

    // Naissance, puis alternance des deux variantes de pleine intensité.
    expect(frames).toEqual([0, 1, 2, 1, 2])
    expect(sceneMock.add.sprite).toHaveBeenCalledOnce()

    renderAt(1000, [])
    expect(sprites[0].frame).toBe(3)
  })

  it('plays a whole animation for an explosion that lasted a single tick', () => {
    const { sprites, renderAt } = createRenderer()

    renderAt(0, [explosion()])
    renderAt(16, [])
    // Sortie de l'état pendant sa naissance : la case finit de s'embraser avant de se dissiper.
    expect(sprites[0].frame).toBe(0)
    expect(sprites[0].visible).toBe(true)

    // La dissipation dure 360 ms à partir de la fin de la naissance (90 ms).
    const fadeFrames = [100, 220, 400].map((now) => {
      renderAt(now, [])
      return sprites[0].frame
    })
    expect(fadeFrames).toEqual([3, 4, 5])
    expect(sprites[0].destroy).not.toHaveBeenCalled()

    renderAt(460, [])
    expect(sprites[0].destroy).toHaveBeenCalledOnce()
  })

  it('destroys present and fading explosions on destroy()', () => {
    const { renderer, sprites, renderAt } = createRenderer()

    const corner = { x: 0, y: 0 }
    renderAt(0, [explosion({ id: 'a' }), explosion({ id: 'b', position: corner, cells: [corner] })])
    renderAt(100, [explosion({ id: 'a' })])
    renderer.destroy()

    expect(sprites).toHaveLength(2)
    for (const sprite of sprites) {
      expect(sprite.destroy).toHaveBeenCalledOnce()
    }
  })
})
