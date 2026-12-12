import type Phaser from 'phaser'
import type { Explosion } from '../../../types/Explosion'
import type { GameMap } from '../../../types/Map'
import type { Position } from '../../../types/Position'
import { assetPath } from '../assetPath'
import { cellsHitByExplosion } from './explosionCells'
import { layoutExplosion, type ExplosionSegmentKind } from './explosionLayout'
import { DEFAULT_TILE_SIZE, gridToWorld } from './gridPosition'
import { usePixelArtFiltering } from './pixelArt'
import { sceneNow, type RenderNow } from './renderClock'

export const EXPLOSION_TEXTURE_KEY = 'explosion'
export const EXPLOSION_ASSET_PATH = assetPath('explosion.png')
export const EXPLOSION_FRAME_SIZE = 32

/**
 * Disposition de public/assets/explosion.png (voir src/render/sprites/explosion.mjs) :
 * une ligne par segment (centre, branche, extrémité ; ces deux derniers dessinés
 * vers la droite), une colonne par phase.
 */
const SHEET_COLUMNS = 6
const SHEET_ROWS: Readonly<Record<ExplosionSegmentKind, number>> = { center: 0, arm: 1, end: 2 }
const BIRTH_COLUMN = 0
const PEAK_COLUMNS = [1, 2]
const FADE_COLUMNS = [3, 4, 5]

/** Durée de la phase de naissance d'une case, en ms. */
const BIRTH_DURATION_MS = 90

/** Intervalle entre les deux variantes de pleine intensité, en ms. */
const FLICKER_INTERVAL_MS = 100

/** Au-dessus des bombes, sous les joueurs. */
const DEFAULT_DEPTH = 6

/**
 * Champs de types/Explosion.ts lus par le rendu, en lecture seule. `cells`, quand
 * le Core le renseigne, donne directement les cases touchées ; à défaut, elles sont
 * obtenues par `resolveCells`.
 */
export type RenderableExplosion = Readonly<Pick<Explosion, 'id' | 'position' | 'range' | 'cells'>>

/** Partie de l'état lue par l'ExplosionRenderer : un GameState complet convient tel quel. */
export interface ExplosionRenderState {
  readonly explosions: readonly RenderableExplosion[]
  /** Carte courante, transmise à `resolveCells`. */
  readonly map: GameMap
}

/** Donne les cases touchées par une explosion qui ne les fournit pas. */
export type ExplosionCellsResolver = (
  explosion: RenderableExplosion,
  map: GameMap,
) => readonly Position[]

export interface ExplosionRendererOptions {
  /**
   * Temps de rendu, en ms. Par défaut `scene.time.now` ; GameScene y branche une
   * horloge qui exclut la pause (voir renderClock.ts).
   */
  readonly now?: RenderNow
  readonly textureKey?: string
  readonly tileSize?: number
  readonly depth?: number
  /** Par défaut, la règle du Core (isHitByExplosion), consultée case par case. */
  readonly resolveCells?: ExplosionCellsResolver
  /** Délai entre l'embrasement de deux cases successives, en ms. */
  readonly propagationDelayMs?: number
  /** Durée de la dissipation, une fois l'explosion sortie de l'état, en ms. */
  readonly dissipationDurationMs?: number
}

interface RenderedSegment {
  readonly sprite: Phaser.GameObjects.Sprite
  readonly row: number
  /** Moment où la flamme atteint cette case. */
  readonly bornAt: number
}

interface RenderedExplosion {
  readonly segments: readonly RenderedSegment[]
  /** Moment où l'explosion a quitté l'état : sa dissipation commence alors. */
  removedAt?: number
}

/** À appeler dans le preload() de la scène, avant de créer l'ExplosionRenderer. */
export function preloadExplosionTexture(
  scene: Phaser.Scene,
  textureKey = EXPLOSION_TEXTURE_KEY,
): void {
  if (!scene.textures.exists(textureKey)) {
    scene.load.spritesheet(textureKey, EXPLOSION_ASSET_PATH, {
      frameWidth: EXPLOSION_FRAME_SIZE,
      frameHeight: EXPLOSION_FRAME_SIZE,
    })
  }
}

/**
 * Affiche les explosions du GameState : un sprite par case touchée. La flamme se
 * propage du centre vers les extrémités quand l'explosion apparaît dans l'état,
 * scintille tant qu'elle y reste, puis se dissipe quand elle en sort.
 *
 * Le renderer ne décide d'aucune règle : ni les cases touchées, ni la durée de
 * l'explosion, qui commence et finit avec sa présence dans l'état. Seules la
 * propagation et la dissipation ont une durée propre, purement visuelle. render()
 * doit être appelé à chaque frame, par exemple depuis la scène de jeu :
 *
 *   preload() : preloadExplosionTexture(this)
 *   create()  : this.explosionRenderer = new ExplosionRenderer(this)
 *   update()  : this.explosionRenderer.render(gameState)
 *   à l'arrêt : this.explosionRenderer.destroy()
 */
export class ExplosionRenderer {
  private readonly now: RenderNow
  /** Explosions présentes dans l'état, par id. */
  private readonly explosions = new Map<string, RenderedExplosion>()
  /** Explosions sorties de l'état, en train de se dissiper. */
  private dissipatingExplosions: RenderedExplosion[] = []
  private readonly textureKey: string
  private readonly tileSize: number
  private readonly depth: number
  private readonly resolveCells: ExplosionCellsResolver
  private readonly propagationDelayMs: number
  private readonly dissipationDurationMs: number

  constructor(
    private readonly scene: Phaser.Scene,
    options: ExplosionRendererOptions = {},
  ) {
    this.now = options.now ?? sceneNow(scene)
    this.textureKey = options.textureKey ?? EXPLOSION_TEXTURE_KEY
    this.tileSize = options.tileSize ?? DEFAULT_TILE_SIZE
    this.depth = options.depth ?? DEFAULT_DEPTH
    this.resolveCells = options.resolveCells ?? cellsHitByExplosion
    this.propagationDelayMs = options.propagationDelayMs ?? 35
    this.dissipationDurationMs = options.dissipationDurationMs ?? 360

    usePixelArtFiltering(scene, this.textureKey)
  }

  render(state: ExplosionRenderState): void {
    const now = this.now()
    const visibleExplosionIds = new Set<string>()

    for (const explosion of state.explosions) {
      visibleExplosionIds.add(explosion.id)

      if (!this.explosions.has(explosion.id)) {
        this.explosions.set(explosion.id, this.createExplosion(explosion, state.map, now))
      }
    }

    // Une explosion sortie de l'état se dissipe avant de disparaître.
    for (const [explosionId, renderedExplosion] of this.explosions) {
      if (!visibleExplosionIds.has(explosionId)) {
        renderedExplosion.removedAt = now
        this.dissipatingExplosions.push(renderedExplosion)
        this.explosions.delete(explosionId)
      }
    }

    for (const renderedExplosion of this.explosions.values()) {
      this.updateExplosion(renderedExplosion, now)
    }

    this.dissipatingExplosions = this.dissipatingExplosions.filter((renderedExplosion) => {
      const finished = this.updateExplosion(renderedExplosion, now)
      if (finished) {
        this.destroyExplosion(renderedExplosion)
      }
      return !finished
    })
  }

  destroy(): void {
    for (const renderedExplosion of [...this.explosions.values(), ...this.dissipatingExplosions]) {
      this.destroyExplosion(renderedExplosion)
    }

    this.explosions.clear()
    this.dissipatingExplosions = []
  }

  private createExplosion(
    explosion: RenderableExplosion,
    map: GameMap,
    now: number,
  ): RenderedExplosion {
    const cells = explosion.cells ?? this.resolveCells(explosion, map)

    const segments = layoutExplosion(explosion.position, cells).map((segment) => {
      const row = SHEET_ROWS[segment.kind]
      const sprite = this.scene.add.sprite(
        gridToWorld(segment.position.x, this.tileSize),
        gridToWorld(segment.position.y, this.tileSize),
        this.textureKey,
        row * SHEET_COLUMNS + BIRTH_COLUMN,
      )

      sprite.setDepth(this.depth)
      sprite.setDisplaySize(this.tileSize, this.tileSize)
      sprite.setAngle(segment.angle)
      sprite.setVisible(false)

      return { sprite, row, bornAt: now + segment.distance * this.propagationDelayMs }
    })

    return { segments }
  }

  /** Met à jour les sprites d'une explosion ; renvoie true quand sa dissipation est finie. */
  private updateExplosion(renderedExplosion: RenderedExplosion, now: number): boolean {
    let finished = true

    for (const segment of renderedExplosion.segments) {
      const column = this.segmentColumn(segment, renderedExplosion.removedAt, now)
      segment.sprite.setVisible(column !== undefined)

      if (column !== undefined) {
        segment.sprite.setFrame(segment.row * SHEET_COLUMNS + column)
      }

      if (column !== undefined || now < segment.bornAt) {
        finished = false
      }
    }

    return finished
  }

  /**
   * Colonne de la sprite sheet à afficher pour ce segment, ou undefined s'il est
   * invisible : pas encore atteint par la flamme, ou déjà dissipé.
   */
  private segmentColumn(
    segment: RenderedSegment,
    removedAt: number | undefined,
    now: number,
  ): number | undefined {
    if (now < segment.bornAt) {
      // La flamme n'a pas encore atteint cette case.
      return undefined
    }

    const peakAt = segment.bornAt + BIRTH_DURATION_MS
    if (now < peakAt) {
      return BIRTH_COLUMN
    }

    // La dissipation commence quand l'explosion quitte l'état, jamais avant la fin
    // de la naissance : chaque case joue toute son animation.
    const fadeAt = Math.max(peakAt, removedAt ?? Number.POSITIVE_INFINITY)
    if (now < fadeAt) {
      return PEAK_COLUMNS[Math.floor((now - peakAt) / FLICKER_INTERVAL_MS) % PEAK_COLUMNS.length]
    }

    const fadeStep = Math.floor(((now - fadeAt) / this.dissipationDurationMs) * FADE_COLUMNS.length)
    return fadeStep < FADE_COLUMNS.length ? FADE_COLUMNS[fadeStep] : undefined
  }

  private destroyExplosion(renderedExplosion: RenderedExplosion): void {
    for (const segment of renderedExplosion.segments) {
      segment.sprite.destroy()
    }
  }
}
