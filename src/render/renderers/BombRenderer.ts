import type Phaser from 'phaser'
import type { Bomb } from '../../../types/Bomb'
import { DEFAULT_TILE_SIZE, gridToWorld } from './gridPosition'
import { usePixelArtFiltering } from './pixelArt'

export const BOMB_TEXTURE_KEY = 'bomb'
export const BOMB_ASSET_PATH = '/assets/bomb.png'
export const BOMB_FRAME_SIZE = 32

/**
 * Disposition de public/assets/bomb.png (voir src/render/sprites/bomb.mjs) :
 * colonne 0 pour la bombe au repos, puis chaque longueur de mèche avec ses
 * variantes d'étincelle.
 */
export const BOMB_IDLE_FRAME = 0
const SPARK_VARIANTS = 2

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
  /** Intervalle entre deux variantes d'étincelle, en ms. */
  readonly sparkIntervalMs?: number
}

interface RenderedBomb {
  readonly sprite: Phaser.GameObjects.Sprite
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
  private readonly textureKey: string
  private readonly tileSize: number
  private readonly depth: number
  private readonly sparkIntervalMs: number

  constructor(
    private readonly scene: Phaser.Scene,
    options: BombRendererOptions = {},
  ) {
    this.textureKey = options.textureKey ?? BOMB_TEXTURE_KEY
    this.tileSize = options.tileSize ?? DEFAULT_TILE_SIZE
    this.depth = options.depth ?? DEFAULT_DEPTH
    this.sparkIntervalMs = options.sparkIntervalMs ?? 90

    usePixelArtFiltering(scene, this.textureKey)
  }

  render(state: BombRenderState): void {
    const now = this.scene.time.now
    const visibleBombIds = new Set<string>()

    for (const bomb of state.bombs) {
      visibleBombIds.add(bomb.id)
      const renderedBomb = this.bombs.get(bomb.id) ?? this.createBomb(bomb)
      this.updateBomb(renderedBomb, bomb, now)
    }

    this.removeMissingBombs(visibleBombIds)
  }

  destroy(): void {
    for (const renderedBomb of this.bombs.values()) {
      renderedBomb.sprite.destroy()
    }

    this.bombs.clear()
  }

  private createBomb(bomb: RenderableBomb): RenderedBomb {
    const sprite = this.scene.add.sprite(
      gridToWorld(bomb.position.x, this.tileSize),
      gridToWorld(bomb.position.y, this.tileSize),
      this.textureKey,
      BOMB_IDLE_FRAME,
    )

    sprite.setDepth(this.depth)
    sprite.setDisplaySize(this.tileSize, this.tileSize)

    const renderedBomb: RenderedBomb = { sprite }
    this.bombs.set(bomb.id, renderedBomb)
    return renderedBomb
  }

  private updateBomb(renderedBomb: RenderedBomb, bomb: RenderableBomb, now: number): void {
    renderedBomb.sprite.setPosition(
      gridToWorld(bomb.position.x, this.tileSize),
      gridToWorld(bomb.position.y, this.tileSize),
    )
    renderedBomb.sprite.setFrame(this.litFrame(0, now))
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
    }
  }
}
