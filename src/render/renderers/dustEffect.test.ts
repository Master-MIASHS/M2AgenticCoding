import type Phaser from 'phaser'
import { describe, expect, it, vi } from 'vitest'
import type { Direction } from '../../../types/Direction'
import {
  DUST_DEPTH,
  DUST_MAX_SIDE,
  DUST_TEXTURE_KEY,
  DustEffects,
  computeDustPuff,
  ensureDustTexture,
} from './dustEffect'

const TILE = 64
// Case (1, 2) : centre à (96, 160), pieds à y = 160 + 0.32 × 64.
const FROM = { x: 1, y: 2 }
const FEET = { x: 96, y: 160 + 0.32 * TILE }

const BACKWARD: [Direction, { x: number; y: number }][] = [
  ['right', { x: -1, y: 0 }],
  ['left', { x: 1, y: 0 }],
  ['down', { x: 0, y: -1 }],
  ['up', { x: 0, y: 1 }],
]

describe('computeDustPuff', () => {
  it('fait partir la poussière à l’opposé du pas', () => {
    for (const [direction, backward] of BACKWARD) {
      const puff = computeDustPuff(FROM, direction, TILE)
      // En moyenne sur la bouffée, le nuage recule par rapport aux pieds.
      const drift =
        puff.reduce((sum, g) => sum + (g.toX - FEET.x) * backward.x + (g.toY - FEET.y) * backward.y, 0) /
        puff.length
      expect(drift).toBeGreaterThan(0)
    }
  })

  it('reste dans l’axe du chemin : ni éventail ni courbe', () => {
    for (const [direction, backward] of BACKWARD) {
      // Écart latéral = composante perpendiculaire au pas, au départ comme à l'arrivée.
      const lateral = (x: number, y: number) => Math.abs((x - FEET.x) * backward.y - (y - FEET.y) * backward.x)
      for (const grain of computeDustPuff(FROM, direction, TILE)) {
        expect(lateral(grain.x, grain.y)).toBeLessThanOrEqual(DUST_MAX_SIDE * TILE + 1e-9)
        expect(lateral(grain.toX, grain.toY)).toBeLessThanOrEqual(DUST_MAX_SIDE * TILE + 1e-9)
      }
    }
  })

  it('naît derrière les pieds et forme une traînée vers la case quittée', () => {
    for (const [direction, backward] of BACKWARD) {
      const along = computeDustPuff(FROM, direction, TILE).map(
        (g) => (g.x - FEET.x) * backward.x + (g.y - FEET.y) * backward.y,
      )
      // Jamais devant les pieds, et pas au-delà de la case quittée.
      for (const distance of along) {
        expect(distance).toBeGreaterThanOrEqual(0)
        expect(distance).toBeLessThan(TILE)
      }
      // Une vraie traînée : des grains aux pieds et d'autres bien plus loin.
      expect(Math.max(...along) - Math.min(...along)).toBeGreaterThan(0.4 * TILE)
    }
  })

  it('mélange de grosses volutes lentes et de petits grains rapides', () => {
    const puff = computeDustPuff(FROM, 'down', TILE)
    const big = puff.filter((g) => g.size >= 0.25 * TILE)
    const small = puff.filter((g) => g.size <= 0.08 * TILE)
    expect(big.length).toBeGreaterThan(0)
    expect(small.length).toBeGreaterThan(0)
    expect(Math.min(...big.map((g) => g.duration))).toBeGreaterThan(Math.max(...small.map((g) => g.duration)))
    for (const grain of puff) expect(grain.grow).toBeGreaterThanOrEqual(1)
  })

  it('est déterministe et suit la taille des cases', () => {
    expect(computeDustPuff(FROM, 'up', TILE)).toEqual(computeDustPuff(FROM, 'up', TILE))

    const small = computeDustPuff({ x: 0, y: 0 }, 'left', 32)
    const large = computeDustPuff({ x: 0, y: 0 }, 'left', 64)
    expect(large[0].x).toBeCloseTo(small[0].x * 2)
    expect(large[0].size).toBeCloseTo(small[0].size * 2)
  })
})

interface ImageMock {
  setDepth: ReturnType<typeof vi.fn>
  setTint: ReturnType<typeof vi.fn>
  setScale: ReturnType<typeof vi.fn>
  setAlpha: ReturnType<typeof vi.fn>
  destroy: ReturnType<typeof vi.fn>
}

function createScene({ canvas = true } = {}) {
  const textures = new Set<string>()
  const images: ImageMock[] = []
  const tweens: { onComplete: () => void; delay: number; duration: number; alpha: { from: number; to: number } }[] = []
  const gradient = { addColorStop: vi.fn() }
  const context = { createRadialGradient: vi.fn(() => gradient), fillRect: vi.fn(), fillStyle: '' }
  const scene = {
    textures: {
      exists: vi.fn((key: string) => textures.has(key)),
      createCanvas: vi.fn((key: string) => {
        if (!canvas) return null
        textures.add(key)
        return { context, refresh: vi.fn() }
      }),
    },
    add: {
      image: vi.fn(() => {
        const image = {} as ImageMock
        for (const method of ['setDepth', 'setTint', 'setScale', 'setAlpha'] as const) {
          image[method] = vi.fn(() => image)
        }
        image.destroy = vi.fn()
        images.push(image)
        return image
      }),
    },
    tweens: {
      add: vi.fn((config) => tweens.push(config)),
      killTweensOf: vi.fn(),
    },
  }
  return { scene: scene as unknown as Phaser.Scene, sceneMock: scene, images, tweens, context }
}

describe('ensureDustTexture', () => {
  it('crée la texture de volute une seule fois', () => {
    const { scene, sceneMock, context } = createScene()

    expect(ensureDustTexture(scene)).toBe(true)
    expect(ensureDustTexture(scene)).toBe(true)

    expect(sceneMock.textures.createCanvas).toHaveBeenCalledTimes(1)
    expect(sceneMock.textures.createCanvas).toHaveBeenCalledWith(DUST_TEXTURE_KEY, 32, 32)
    expect(context.createRadialGradient).toHaveBeenCalledOnce()
  })
})

describe('DustEffects', () => {
  it('crée chaque grain invisible, sous les joueurs, puis le fait apparaître et s’effacer', () => {
    const { scene, images, tweens } = createScene()
    const dust = new DustEffects(scene, TILE)

    dust.spawn(FROM, 'right')

    const expected = computeDustPuff(FROM, 'right', TILE).length
    expect(images).toHaveLength(expected)
    expect(dust.activeCount).toBe(expected)
    for (const image of images) {
      expect(image.setDepth).toHaveBeenCalledWith(DUST_DEPTH)
      expect(image.setAlpha).toHaveBeenCalledWith(0)
    }
    for (const tween of tweens) {
      expect(tween.alpha.from).toBeGreaterThan(0)
      expect(tween.alpha.to).toBe(0)
    }
    // Les grains n'apparaissent pas tous en même temps.
    expect(new Set(tweens.map((t) => t.delay)).size).toBeGreaterThan(1)
  })

  it('détruit chaque grain à la fin de son animation : rien ne s’accumule', () => {
    const { scene, images, tweens } = createScene()
    const dust = new DustEffects(scene, TILE)

    dust.spawn(FROM, 'down')
    dust.spawn(FROM, 'up')
    for (const tween of tweens) tween.onComplete()

    expect(dust.activeCount).toBe(0)
    for (const image of images) expect(image.destroy).toHaveBeenCalledOnce()
  })

  it('détruit les grains encore visibles, une seule fois, à destroy()', () => {
    const { scene, sceneMock, images, tweens } = createScene()
    const dust = new DustEffects(scene, TILE)

    dust.spawn(FROM, 'left')
    dust.destroy()
    // Un onComplete tardif après destroy() ne doit rien détruire deux fois.
    for (const tween of tweens) tween.onComplete()

    expect(dust.activeCount).toBe(0)
    for (const image of images) {
      expect(image.destroy).toHaveBeenCalledOnce()
      expect(sceneMock.tweens.killTweensOf).toHaveBeenCalledWith(image)
    }
  })

  it('n’affiche rien si la texture ne peut pas être créée', () => {
    const { scene, sceneMock } = createScene({ canvas: false })
    const dust = new DustEffects(scene, TILE)

    dust.spawn(FROM, 'left')

    expect(sceneMock.add.image).not.toHaveBeenCalled()
  })
})
