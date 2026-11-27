import type Phaser from 'phaser'
import type { Direction } from '../../../types/Direction'
import type { Position } from '../../../types/Position'
import { gridToWorld } from './gridPosition'

/** Au-dessus de la carte (0), sous les objets (4), les bombes (5) et les joueurs (10). */
export const DUST_DEPTH = 3
export const DUST_TEXTURE_KEY = 'dust-puff'
/** Côté de la texture de volute, en pixels. */
const TEXTURE_SIZE = 32

/** Teintes de terre sèche, de la plus claire à la plus sombre. */
const DUST_TINTS = [0xefe3cc, 0xd8c3a0, 0xc4a77e, 0xa98b63] as const

/** Sens de déplacement de chaque direction, sur la grille (y vers le bas). */
const STEP: Readonly<Record<Direction, Position>> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
}

/** Écart maximal d'un grain de part et d'autre du chemin, en fraction de case. */
export const DUST_MAX_SIDE = 0.04

/**
 * Recette d'une bouffée, en fractions de case et dans le repère du pas :
 * `back` recule vers la case quittée, `side` décale à peine sur le côté.
 * Les grains sont alignés derrière les pieds et reculent tout droit : la
 * traînée suit le chemin, sans s'ouvrir en éventail ni se courber.
 * Valeurs fixes plutôt qu'aléatoires : la bouffée est identique à chaque pas.
 */
const RECIPE = [
  // Volutes le long du chemin : plus elles sont loin des pieds, plus elles sont
  // anciennes, petites et pâles, comme une traînée qui retombe.
  { back: 0.0, side: 0.0, toBack: 0.16, size: 0.32, grow: 2.0, alpha: 0.55, delay: 0, duration: 560, tint: 1 },
  { back: 0.14, side: 0.02, toBack: 0.3, size: 0.28, grow: 1.9, alpha: 0.5, delay: 20, duration: 520, tint: 0 },
  { back: 0.28, side: -0.02, toBack: 0.44, size: 0.24, grow: 1.8, alpha: 0.42, delay: 40, duration: 480, tint: 1 },
  { back: 0.42, side: 0.01, toBack: 0.58, size: 0.2, grow: 1.7, alpha: 0.34, delay: 60, duration: 440, tint: 0 },
  { back: 0.56, side: -0.01, toBack: 0.7, size: 0.16, grow: 1.6, alpha: 0.26, delay: 80, duration: 400, tint: 2 },
  // Cœur plus dense, juste derrière les talons.
  { back: 0.06, side: -0.01, toBack: 0.26, size: 0.18, grow: 1.8, alpha: 0.6, delay: 10, duration: 460, tint: 2 },
  { back: 0.2, side: 0.01, toBack: 0.4, size: 0.16, grow: 1.7, alpha: 0.5, delay: 30, duration: 420, tint: 3 },
  // Grains projetés tout droit vers l'arrière : petits, rapides, plus loin.
  { back: 0.1, side: 0.0, toBack: 0.62, size: 0.06, grow: 1.1, alpha: 0.8, delay: 0, duration: 300, tint: 3 },
  { back: 0.18, side: 0.03, toBack: 0.74, size: 0.05, grow: 1.0, alpha: 0.75, delay: 15, duration: 320, tint: 2 },
  { back: 0.14, side: -0.03, toBack: 0.68, size: 0.05, grow: 1.0, alpha: 0.75, delay: 25, duration: 300, tint: 3 },
] as const

export interface DustGrain {
  /** Positions de départ et d'arrivée, en pixels. */
  readonly x: number
  readonly y: number
  readonly toX: number
  readonly toY: number
  /** Diamètre affiché au départ, en pixels ; il est multiplié par `grow` à l'arrivée. */
  readonly size: number
  readonly grow: number
  readonly alpha: number
  readonly tint: number
  readonly delay: number
  readonly duration: number
}

/**
 * Calcule les grains soulevés par un pas vers `direction`, aux pieds d'un
 * personnage posé sur la case `from`. Fonction pure, sans Phaser : la poussière
 * forme une traînée droite derrière les pieds et recule dans l'axe du pas.
 */
export function computeDustPuff(from: Position, direction: Direction, tileSize: number): DustGrain[] {
  const step = STEP[direction]
  // Perpendiculaire au pas : seulement un léger décalage, pour un bord moins net.
  const side = { x: -step.y, y: step.x }
  const feetX = gridToWorld(from.x, tileSize)
  const feetY = gridToWorld(from.y, tileSize) + tileSize * 0.32

  const at = (back: number, sideways: number) => ({
    x: feetX + (-step.x * back + side.x * sideways) * tileSize,
    y: feetY + (-step.y * back + side.y * sideways) * tileSize,
  })

  return RECIPE.map((grain) => {
    // Même décalage latéral au départ et à l'arrivée : le grain recule en ligne droite.
    const start = at(grain.back, grain.side)
    const end = at(grain.toBack, grain.side)
    return {
      x: start.x,
      y: start.y,
      toX: end.x,
      toY: end.y,
      size: Math.max(2, grain.size * tileSize),
      grow: grain.grow,
      alpha: grain.alpha,
      tint: DUST_TINTS[grain.tint],
      delay: grain.delay,
      duration: grain.duration,
    }
  })
}

/**
 * Crée une fois la texture de volute : un disque blanc au bord très doux,
 * teinté ensuite grain par grain. Sans elle, la poussière n'est pas affichée.
 */
export function ensureDustTexture(scene: Phaser.Scene): boolean {
  if (scene.textures.exists(DUST_TEXTURE_KEY)) {
    return true
  }
  const texture = scene.textures.createCanvas(DUST_TEXTURE_KEY, TEXTURE_SIZE, TEXTURE_SIZE)
  if (!texture) {
    return false
  }
  const ctx = texture.context
  const r = TEXTURE_SIZE / 2
  const gradient = ctx.createRadialGradient(r, r, 0, r, r, r)
  gradient.addColorStop(0, 'rgba(255,255,255,1)')
  gradient.addColorStop(0.45, 'rgba(255,255,255,0.65)')
  gradient.addColorStop(0.8, 'rgba(255,255,255,0.18)')
  gradient.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, TEXTURE_SIZE, TEXTURE_SIZE)
  texture.refresh()
  return true
}

/**
 * Bouffées de poussière en cours. Chaque grain gonfle, dérive en ralentissant
 * (frottement de l'air) et s'efface, puis est détruit : rien ne s'accumule.
 */
export class DustEffects {
  private readonly grains = new Set<Phaser.GameObjects.Image>()
  private readonly enabled: boolean

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly tileSize: number,
    private readonly depth = DUST_DEPTH,
  ) {
    this.enabled = ensureDustTexture(scene)
  }

  spawn(from: Position, direction: Direction): void {
    if (!this.enabled) {
      return
    }
    for (const grain of computeDustPuff(from, direction, this.tileSize)) {
      const startScale = grain.size / TEXTURE_SIZE
      const image = this.scene.add.image(grain.x, grain.y, DUST_TEXTURE_KEY)
      image.setDepth(this.depth).setTint(grain.tint).setScale(startScale).setAlpha(0)
      this.grains.add(image)

      this.scene.tweens.add({
        targets: image,
        x: grain.toX,
        y: grain.toY,
        scale: startScale * grain.grow,
        // Apparaît vite puis s'estompe lentement, comme une poussière qui retombe.
        alpha: { from: grain.alpha, to: 0, ease: 'Sine.easeIn' },
        delay: grain.delay,
        duration: grain.duration,
        ease: 'Cubic.easeOut',
        onComplete: () => this.remove(image),
      })
    }
  }

  /** Nombre de grains encore affichés. */
  get activeCount(): number {
    return this.grains.size
  }

  destroy(): void {
    for (const image of [...this.grains]) {
      this.remove(image)
    }
  }

  private remove(image: Phaser.GameObjects.Image): void {
    if (!this.grains.delete(image)) {
      return
    }
    this.scene.tweens.killTweensOf(image)
    image.destroy()
  }
}
