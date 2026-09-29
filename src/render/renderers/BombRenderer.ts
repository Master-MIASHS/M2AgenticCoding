import type Phaser from 'phaser'
import type { Bomb } from '../../../types/Bomb'
import { ObservedFuseDurations } from '../adapters/fuseDuration'
import { DEFAULT_TILE_SIZE, gridToWorld } from './gridPosition'
import { usePixelArtFiltering } from './pixelArt'

export const BOMB_TEXTURE_KEY = 'bomb'
export const BOMB_ASSET_PATH = '/assets/bomb.png'
export const BOMB_FRAME_SIZE = 32

/**
 * Disposition de public/assets/bomb.png (voir src/render/sprites/bomb.mjs) :
 * colonne 0 pour la bombe au repos, puis chaque longueur de mèche avec ses
 * variantes d'étincelle ; ligne 1 pour le corps chauffé du clignotement.
 */
export const BOMB_IDLE_FRAME = 0
const SHEET_COLUMNS = 9
const FUSE_LEVELS = 4
const SPARK_VARIANTS = 2
const HOT_ROW = 1

/** Part de la mèche consumée à partir de laquelle la bombe clignote. */
const BLINK_FROM_PROGRESS = 0.5

/** Période du clignotement, en ms : quand il commence, puis juste avant l'explosion. */
const BLINK_PERIOD_MS = { start: 320, end: 90 }

/** Période de la pulsation, en ms : mèche neuve, puis mèche consumée. */
const PULSE_PERIOD_MS = { start: 900, end: 260 }

/** Au-dessus du sol, sous les explosions et les joueurs. */
const DEFAULT_DEPTH = 5

/** Champs de types/Bomb.ts lus par le rendu, en lecture seule. */
export type RenderableBomb = Readonly<Pick<Bomb, 'id' | 'position' | 'timer'>>

/** Partie de l'état lue par le BombRenderer : un GameState complet convient tel quel. */
export interface BombRenderState {
  readonly bombs: readonly RenderableBomb[]
}

export interface BombRendererOptions {
  readonly textureKey?: string
  readonly tileSize?: number
  readonly depth?: number
  /**
   * Durée totale de la mèche, dans l'unité de `Bomb.timer`, si le Core l'expose.
   * À défaut, elle est estimée pour chaque bombe (voir adapters/fuseDuration.ts).
   */
  readonly fuseDuration?: number
  /** Intervalle entre deux variantes d'étincelle, en ms. */
  readonly sparkIntervalMs?: number
  /** Amplitude de la pulsation, en part de la taille ; 0 pour la désactiver. */
  readonly pulseAmplitude?: number
}

interface RenderedBomb {
  readonly sprite: Phaser.GameObjects.Sprite
  readonly baseScaleX: number
  readonly baseScaleY: number
  lastRenderedAt: number
  /** Avancement dans la période de clignotement, de 0 à 1. */
  blinkPhase: number
  /** Avancement dans la période de pulsation, de 0 à 1. */
  pulsePhase: number
}

/** À appeler dans le preload() de la scène, avant de créer le BombRenderer. */
export function preloadBombTexture(scene: Phaser.Scene, textureKey = BOMB_TEXTURE_KEY): void {
  if (!scene.textures.exists(textureKey)) {
    scene.load.spritesheet(textureKey, BOMB_ASSET_PATH, {
      frameWidth: BOMB_FRAME_SIZE,
      frameHeight: BOMB_FRAME_SIZE,
    })
  }
}

/**
 * Affiche les bombes du GameState : un sprite par bombe, créé à sa pose et
 * supprimé quand elle quitte l'état, l'explosion prenant alors le relais.
 *
 * Le renderer ne décide d'aucune règle : il lit l'état et l'anime. render()
 * doit être appelé à chaque frame, par exemple depuis la scène de jeu :
 *
 *   preload() : preloadBombTexture(this)
 *   create()  : this.bombRenderer = new BombRenderer(this)
 *   update()  : this.bombRenderer.render(gameState)
 *   à l'arrêt : this.bombRenderer.destroy()
 */
export class BombRenderer {
  private readonly bombs = new Map<string, RenderedBomb>()
  private readonly observedFuseDurations = new ObservedFuseDurations()
  private readonly textureKey: string
  private readonly tileSize: number
  private readonly depth: number
  private readonly fuseDuration?: number
  private readonly sparkIntervalMs: number
  private readonly pulseAmplitude: number

  constructor(
    private readonly scene: Phaser.Scene,
    options: BombRendererOptions = {},
  ) {
    this.textureKey = options.textureKey ?? BOMB_TEXTURE_KEY
    this.tileSize = options.tileSize ?? DEFAULT_TILE_SIZE
    this.depth = options.depth ?? DEFAULT_DEPTH
    this.fuseDuration = options.fuseDuration
    this.sparkIntervalMs = options.sparkIntervalMs ?? 90
    this.pulseAmplitude = options.pulseAmplitude ?? 0.06

    usePixelArtFiltering(scene, this.textureKey)
  }

  render(state: BombRenderState): void {
    const now = this.scene.time.now
    const visibleBombIds = new Set<string>()

    for (const bomb of state.bombs) {
      visibleBombIds.add(bomb.id)
      const renderedBomb = this.bombs.get(bomb.id) ?? this.createBomb(bomb, now)
      this.updateBomb(renderedBomb, bomb, now)
    }

    this.removeMissingBombs(visibleBombIds)
  }

  destroy(): void {
    for (const renderedBomb of this.bombs.values()) {
      renderedBomb.sprite.destroy()
    }

    this.bombs.clear()
    this.observedFuseDurations.clear()
  }

  private createBomb(bomb: RenderableBomb, now: number): RenderedBomb {
    const sprite = this.scene.add.sprite(
      gridToWorld(bomb.position.x, this.tileSize),
      gridToWorld(bomb.position.y, this.tileSize),
      this.textureKey,
      BOMB_IDLE_FRAME,
    )

    sprite.setDepth(this.depth)
    sprite.setDisplaySize(this.tileSize, this.tileSize)

    const renderedBomb: RenderedBomb = {
      sprite,
      baseScaleX: sprite.scaleX,
      baseScaleY: sprite.scaleY,
      lastRenderedAt: now,
      blinkPhase: 0,
      pulsePhase: 0,
    }
    this.bombs.set(bomb.id, renderedBomb)
    return renderedBomb
  }

  private updateBomb(renderedBomb: RenderedBomb, bomb: RenderableBomb, now: number): void {
    const { sprite } = renderedBomb
    sprite.setPosition(
      gridToWorld(bomb.position.x, this.tileSize),
      gridToWorld(bomb.position.y, this.tileSize),
    )

    const progress = this.fuseProgress(bomb)
    this.advancePhases(renderedBomb, progress, now - renderedBomb.lastRenderedAt)
    renderedBomb.lastRenderedAt = now

    // La mèche raccourcit par paliers ; en fin de mèche, la bombe alterne avec
    // sa version chauffée.
    const fuseLevel = Math.min(FUSE_LEVELS - 1, Math.floor(progress * FUSE_LEVELS))
    const hot = progress >= BLINK_FROM_PROGRESS && renderedBomb.blinkPhase >= 0.5
    sprite.setFrame((hot ? HOT_ROW * SHEET_COLUMNS : 0) + this.litFrame(fuseLevel, now))

    // Écrasement et étirement : la bombe « respire ».
    const squash = this.pulseAmplitude * Math.sin(renderedBomb.pulsePhase * 2 * Math.PI)
    sprite.setScale(renderedBomb.baseScaleX * (1 + squash), renderedBomb.baseScaleY * (1 - squash))
  }

  /** Fait avancer pulsation et clignotement, d'autant plus vite que la mèche est consumée. */
  private advancePhases(renderedBomb: RenderedBomb, progress: number, elapsedMs: number): void {
    const pulsePeriodMs = interpolate(PULSE_PERIOD_MS.start, PULSE_PERIOD_MS.end, progress)
    renderedBomb.pulsePhase = (renderedBomb.pulsePhase + elapsedMs / pulsePeriodMs) % 1

    if (progress < BLINK_FROM_PROGRESS) {
      renderedBomb.blinkPhase = 0
      return
    }

    const blinkProgress = (progress - BLINK_FROM_PROGRESS) / (1 - BLINK_FROM_PROGRESS)
    const blinkPeriodMs = interpolate(BLINK_PERIOD_MS.start, BLINK_PERIOD_MS.end, blinkProgress)
    renderedBomb.blinkPhase = (renderedBomb.blinkPhase + elapsedMs / blinkPeriodMs) % 1
  }

  /** Part de la mèche déjà consumée : de 0 à la pose à 1 au dernier tick avant l'explosion. */
  private fuseProgress(bomb: RenderableBomb): number {
    const duration = this.fuseDuration ?? this.observedFuseDurations.observe(bomb.id, bomb.timer)
    return duration > 0 ? clamp01(1 - bomb.timer / duration) : 1
  }

  /** Frame d'une bombe allumée : longueur de mèche `fuseLevel`, étincelle qui scintille. */
  private litFrame(fuseLevel: number, now: number): number {
    const sparkVariant = Math.floor(now / this.sparkIntervalMs) % SPARK_VARIANTS
    return 1 + fuseLevel * SPARK_VARIANTS + sparkVariant
  }

  private removeMissingBombs(visibleBombIds: ReadonlySet<string>): void {
    for (const [bombId, renderedBomb] of this.bombs) {
      if (visibleBombIds.has(bombId)) {
        continue
      }

      renderedBomb.sprite.destroy()
      this.bombs.delete(bombId)
      this.observedFuseDurations.forget(bombId)
    }
  }
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value))
}

function interpolate(from: number, to: number, progress: number): number {
  return from + (to - from) * clamp01(progress)
}
