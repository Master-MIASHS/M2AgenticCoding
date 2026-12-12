import type Phaser from 'phaser'
import type { GameState } from '../../../types/GameState'
import { TileType } from '../../../types/Map'
import type { Position } from '../../../types/Position'
import { clamp01, interpolate } from './animationMath'
import { DustEffects } from './dustEffect'
import { DEFAULT_TILE_SIZE, gridToWorld } from './gridPosition'
import { MAP_TILES_TEXTURE_KEY, mapTileFrame } from './mapTiles'
import { sceneNow, type RenderNow } from './renderClock'

/** Orange de l'annonce de mort subite, distinct du rouge des zones de bombe. */
export const SUDDEN_DEATH_WARNING_COLOR = 0xff8a1f

/** Ombre portée du bloc qui va tomber. */
const SHADOW_COLOR = 0x000000

/** Durée de la chute du bloc, d'une demi-case au-dessus jusqu'à sa case (purement visuel). */
export const SUDDEN_DEATH_FALL_MS = 220

/** Tremblement léger de la caméra à l'impact : durée (ms) et intensité (part de l'écran). */
export const SUDDEN_DEATH_SHAKE = { durationMs: 120, intensity: 0.004 } as const

/** Temps (visuel) pour que l'annonce atteigne sa pleine intensité. */
const WARNING_RAMP_MS = 1500

/** Période du clignotement de l'annonce, en ms. */
const WARNING_PULSE_MS = 400

/** Opacité du marquage orange, au début puis en pleine intensité (avant clignotement). */
const MARK_ALPHA = { from: 0.2, to: 0.55 }
/** Ombre du bloc : taille (part de la case) et opacité, au début puis en pleine intensité. */
const SHADOW_SCALE = { from: 0.35, to: 0.9 }
const SHADOW_ALPHA = { from: 0.2, to: 0.5 }

/** Au-dessus des zones de bombe (2), sous la poussière (3). */
const DEFAULT_DEPTH = 2.5
/** Le bloc qui tombe passe au-dessus des explosions (6), sous les joueurs (10). */
const DEFAULT_FALL_DEPTH = 7

export interface SuddenDeathRendererOptions {
  /**
   * Temps de rendu, en ms. Par défaut `scene.time.now` ; GameScene y branche une
   * horloge qui exclut la pause (voir renderClock.ts).
   */
  readonly now?: RenderNow
  readonly tileSize?: number
  readonly depth?: number
  readonly fallDepth?: number
  /** Planche des cases, chargée par preloadMapTiles(). */
  readonly textureKey?: string
  /** Fait trembler la caméra à l'impact (activé par défaut). */
  readonly cameraShake?: boolean
}

interface WarningMark {
  readonly mark: Phaser.GameObjects.Rectangle
  readonly shadow: Phaser.GameObjects.Ellipse
  readonly since: number
}

interface FallingBlock {
  readonly image: Phaser.GameObjects.Image
  readonly position: Position
  readonly startedAt: number
}

/**
 * Mort subite : marque chaque case de `GameState.dangerWarnings` (hachure orange
 * qui clignote et s'intensifie, ombre du bloc qui grandit), puis, quand une case
 * annoncée devient `WALL`, joue la chute du bloc d'une demi-case avec un nuage de
 * poussière (DustEffects) et un léger tremblement de caméra. Le renderer ne
 * décide de rien : il constate l'annonce puis le mur dans l'état. render() est à
 * appeler à chaque frame, et à chaque état reçu pour ne manquer aucune transition.
 */
export class SuddenDeathRenderer {
  private readonly now: RenderNow
  private readonly tileSize: number
  private readonly depth: number
  private readonly fallDepth: number
  private readonly textureKey: string
  private readonly cameraShake: boolean
  private readonly marks = new Map<string, WarningMark>()
  /** Cases annoncées pas encore devenues murs. */
  private readonly announced = new Map<string, Position>()
  private readonly falls = new Map<string, FallingBlock>()
  /** Créée au premier impact seulement : la texture de poussière demande le canvas. */
  private dust: DustEffects | null = null

  constructor(
    private readonly scene: Phaser.Scene,
    options: SuddenDeathRendererOptions = {},
  ) {
    this.now = options.now ?? sceneNow(scene)
    this.tileSize = options.tileSize ?? DEFAULT_TILE_SIZE
    this.depth = options.depth ?? DEFAULT_DEPTH
    this.fallDepth = options.fallDepth ?? DEFAULT_FALL_DEPTH
    this.textureKey = options.textureKey ?? MAP_TILES_TEXTURE_KEY
    this.cameraShake = options.cameraShake ?? true
  }

  render(state: Readonly<Pick<GameState, 'map' | 'dangerWarnings'>>): void {
    const now = this.now()
    const warnings = state.dangerWarnings ?? []
    const warned = new Set<string>()

    for (const position of warnings) {
      const key = keyOf(position)
      warned.add(key)
      this.announced.set(key, { x: position.x, y: position.y })
      const mark = this.marks.get(key) ?? this.createMark(key, position, now)
      this.updateMark(mark, now)
    }

    for (const [key, mark] of this.marks) {
      if (warned.has(key)) continue
      mark.mark.destroy()
      mark.shadow.destroy()
      this.marks.delete(key)
    }

    for (const [key, position] of this.announced) {
      if (state.map.tiles[position.y]?.[position.x] === TileType.WALL) {
        this.announced.delete(key)
        if (!this.falls.has(key)) this.startFall(key, position, state, now)
      } else if (!warned.has(key)) {
        // Annonce retirée sans mur (nouvelle partie...) : on l'oublie.
        this.announced.delete(key)
      }
    }

    this.updateFalls(now)
  }

  destroy(): void {
    for (const { mark, shadow } of this.marks.values()) {
      mark.destroy()
      shadow.destroy()
    }
    for (const { image } of this.falls.values()) image.destroy()
    this.marks.clear()
    this.announced.clear()
    this.falls.clear()
    this.dust?.destroy()
    this.dust = null
  }

  private createMark(key: string, position: Position, now: number): WarningMark {
    const x = gridToWorld(position.x, this.tileSize)
    const y = gridToWorld(position.y, this.tileSize)
    const mark = this.scene.add.rectangle(x, y, this.tileSize, this.tileSize, SUDDEN_DEATH_WARNING_COLOR)
    mark.setDepth(this.depth)
    const shadow = this.scene.add.ellipse(x, y, this.tileSize, this.tileSize * 0.5, SHADOW_COLOR)
    shadow.setDepth(this.depth)
    const created = { mark, shadow, since: now }
    this.marks.set(key, created)
    return created
  }

  private updateMark({ mark, shadow, since }: WarningMark, now: number): void {
    const intensity = clamp01((now - since) / WARNING_RAMP_MS)
    // Clignote plus franchement à mesure que la chute approche.
    const pulse = 0.5 + 0.5 * Math.cos((2 * Math.PI * (now - since)) / WARNING_PULSE_MS)
    const blink = 1 - 0.5 * intensity * (1 - pulse)
    mark.setAlpha(lerp(MARK_ALPHA, intensity) * blink)
    shadow.setScale(lerp(SHADOW_SCALE, intensity))
    shadow.setAlpha(lerp(SHADOW_ALPHA, intensity))
  }

  private startFall(
    key: string,
    position: Position,
    state: Readonly<Pick<GameState, 'map'>>,
    now: number,
  ): void {
    const image = this.scene.add.image(
      gridToWorld(position.x, this.tileSize),
      gridToWorld(position.y, this.tileSize) - this.tileSize / 2,
      this.textureKey,
      mapTileFrame(state.map, position),
    )
    image.setDisplaySize(this.tileSize, this.tileSize)
    image.setDepth(this.fallDepth)
    this.falls.set(key, { image, position, startedAt: now })
  }

  private updateFalls(now: number): void {
    for (const [key, fall] of this.falls) {
      const progress = clamp01((now - fall.startedAt) / SUDDEN_DEATH_FALL_MS)
      if (progress < 1) {
        // Chute accélérée (ease-in quadratique).
        const landingY = gridToWorld(fall.position.y, this.tileSize)
        fall.image.setY(landingY - (this.tileSize / 2) * (1 - progress * progress))
        continue
      }
      fall.image.destroy()
      this.falls.delete(key)
      this.land(fall.position)
    }
  }

  /** Impact : poussière de part et d'autre du bloc, et léger tremblement. */
  private land(position: Position): void {
    this.dust ??= new DustEffects(this.scene, this.tileSize)
    this.dust.spawn(position, 'left')
    this.dust.spawn(position, 'right')
    if (this.cameraShake) {
      this.scene.cameras.main.shake(SUDDEN_DEATH_SHAKE.durationMs, SUDDEN_DEATH_SHAKE.intensity)
    }
  }
}

function keyOf({ x, y }: Position): string {
  return `${x.toString()},${y.toString()}`
}

function lerp(range: { readonly from: number; readonly to: number }, progress: number): number {
  return interpolate(range.from, range.to, progress)
}
