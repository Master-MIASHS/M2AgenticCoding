import type Phaser from 'phaser'
import type { Direction } from '../../../types/Direction'
import type { GameState } from '../../../types/GameState'
import type { Player } from '../../../types/Player'
import type { Position } from '../../../types/Position'

export const PLAYER_TEXTURE_KEY = 'player-character'
export const PLAYER_ASSET_PATH = '/assets/player-character.png'

export interface PlayerRendererOptions {
  readonly textureKey?: string
  readonly tileSize?: number
  readonly depth?: number
  readonly walkFrameRate?: number
  readonly movementHoldMs?: number
  /** Durée du glissement d'une case à l'autre ; 0 pour placer le sprite directement. */
  readonly moveDurationMs?: number
  readonly deathDurationMs?: number
}

interface RenderedPlayer {
  readonly sprite: Phaser.GameObjects.Sprite
  readonly baseScaleX: number
  readonly baseScaleY: number
  lastPosition: Position
  lastMovedAt: number
  dying: boolean
  /** Position affichée (en pixels) et trajet en cours entre deux cases. */
  x: number
  y: number
  fromX: number
  fromY: number
  toX: number
  toY: number
  moveStartedAt: number
}

const DIRECTIONS: readonly Direction[] = ['down', 'left', 'right', 'up']
const FRAME_COLUMNS = 4
const FRAME_ROWS = 4
const IDLE_COLUMN = 0
const WALK_COLUMNS = [1, 2, 3, 2] as const
/** Au-delà de ce retard (en cases), le sprite est replacé directement sur sa case. */
const MAX_SLIDE_TILES = 1.5

export class PlayerRenderer {
  private readonly players = new Map<Player['id'], RenderedPlayer>()
  private readonly textureKey: string
  private readonly tileSize: number
  private readonly depth: number
  private readonly walkFrameRate: number
  private readonly movementHoldMs: number
  private readonly moveDurationMs: number
  private readonly deathDurationMs: number

  constructor(
    private readonly scene: Phaser.Scene,
    options: PlayerRendererOptions = {},
  ) {
    this.textureKey = options.textureKey ?? PLAYER_TEXTURE_KEY
    this.tileSize = options.tileSize ?? 64
    this.depth = options.depth ?? 10
    this.walkFrameRate = options.walkFrameRate ?? 8
    this.movementHoldMs = options.movementHoldMs ?? 120
    this.moveDurationMs = options.moveDurationMs ?? 150
    this.deathDurationMs = options.deathDurationMs ?? 500

    this.createAnimations()
  }

  render(state: GameState): void {
    const visiblePlayerIds = new Set<Player['id']>()

    for (const player of state.players) {
      visiblePlayerIds.add(player.id)

      const renderedPlayer = this.players.get(player.id) ?? this.createPlayer(player)
      this.updatePlayer(renderedPlayer, player)
    }

    this.removeMissingPlayers(visiblePlayerIds)
  }

  destroy(): void {
    for (const renderedPlayer of this.players.values()) {
      this.destroyPlayer(renderedPlayer)
    }

    this.players.clear()
  }

  private createPlayer(player: Player): RenderedPlayer {
    const sprite = this.scene.add.sprite(
      this.gridToWorld(player.position.x),
      this.gridToWorld(player.position.y),
      this.textureKey,
      this.frameName(player.direction, IDLE_COLUMN),
    )

    sprite.setDepth(this.depth)
    sprite.setDisplaySize(this.tileSize, this.tileSize)

    const renderedPlayer: RenderedPlayer = {
      sprite,
      baseScaleX: sprite.scaleX,
      baseScaleY: sprite.scaleY,
      lastPosition: { ...player.position },
      lastMovedAt: Number.NEGATIVE_INFINITY,
      dying: false,
      x: this.gridToWorld(player.position.x),
      y: this.gridToWorld(player.position.y),
      fromX: this.gridToWorld(player.position.x),
      fromY: this.gridToWorld(player.position.y),
      toX: this.gridToWorld(player.position.x),
      toY: this.gridToWorld(player.position.y),
      moveStartedAt: Number.NEGATIVE_INFINITY,
    }

    this.players.set(player.id, renderedPlayer)
    return renderedPlayer
  }

  private updatePlayer(renderedPlayer: RenderedPlayer, player: Player): void {
    const { sprite } = renderedPlayer
    const positionChanged =
      renderedPlayer.lastPosition.x !== player.position.x ||
      renderedPlayer.lastPosition.y !== player.position.y

    const sliding = this.moveSprite(renderedPlayer, player)

    if (!player.alive) {
      this.playDeath(renderedPlayer)
      this.rememberPlayerState(renderedPlayer, player)
      return
    }

    if (renderedPlayer.dying) {
      this.restorePlayer(renderedPlayer)
    }

    if (positionChanged) {
      renderedPlayer.lastMovedAt = this.scene.time.now
    }

    const inferredMovement =
      positionChanged ||
      sliding ||
      this.scene.time.now - renderedPlayer.lastMovedAt <= this.movementHoldMs

    if (inferredMovement) {
      this.playWalk(sprite, player.direction)
    } else {
      this.showIdle(sprite, player.direction)
    }

    this.rememberPlayerState(renderedPlayer, player)
  }

  /**
   * Fait glisser le sprite vers la case du joueur au lieu de l'y placer d'un
   * coup. Le trajet repart de la position affichée ; un sprite trop en retard
   * (touches martelées) ou un saut de plusieurs cases est replacé directement,
   * pour que l'affichage ne dérive jamais de l'état. Renvoie vrai tant que le
   * sprite est en route.
   */
  private moveSprite(renderedPlayer: RenderedPlayer, player: Player): boolean {
    const toX = this.gridToWorld(player.position.x)
    const toY = this.gridToWorld(player.position.y)
    const now = this.scene.time.now

    if (toX !== renderedPlayer.toX || toY !== renderedPlayer.toY) {
      const lag = Math.hypot(toX - renderedPlayer.x, toY - renderedPlayer.y)
      const tooFar = lag > this.tileSize * MAX_SLIDE_TILES

      renderedPlayer.fromX = tooFar ? toX : renderedPlayer.x
      renderedPlayer.fromY = tooFar ? toY : renderedPlayer.y
      renderedPlayer.toX = toX
      renderedPlayer.toY = toY
      renderedPlayer.moveStartedAt = now
    }

    const progress =
      this.moveDurationMs > 0
        ? Math.min(1, Math.max(0, (now - renderedPlayer.moveStartedAt) / this.moveDurationMs))
        : 1

    renderedPlayer.x =
      progress >= 1
        ? renderedPlayer.toX
        : renderedPlayer.fromX + (renderedPlayer.toX - renderedPlayer.fromX) * progress
    renderedPlayer.y =
      progress >= 1
        ? renderedPlayer.toY
        : renderedPlayer.fromY + (renderedPlayer.toY - renderedPlayer.fromY) * progress
    renderedPlayer.sprite.setPosition(renderedPlayer.x, renderedPlayer.y)

    return progress < 1
  }

  private playWalk(sprite: Phaser.GameObjects.Sprite, direction: Direction): void {
    const animationKey = this.animationKey(direction)

    if (sprite.anims.currentAnim?.key !== animationKey || !sprite.anims.isPlaying) {
      sprite.play(animationKey)
    }
  }

  private showIdle(sprite: Phaser.GameObjects.Sprite, direction: Direction): void {
    sprite.anims.stop()
    sprite.setFrame(this.frameName(direction, IDLE_COLUMN))
  }

  private playDeath(renderedPlayer: RenderedPlayer): void {
    if (renderedPlayer.dying) {
      return
    }

    renderedPlayer.dying = true
    renderedPlayer.sprite.anims.stop()

    this.scene.tweens.add({
      targets: renderedPlayer.sprite,
      alpha: 0,
      angle: 90,
      scaleX: renderedPlayer.baseScaleX * 0.5,
      scaleY: renderedPlayer.baseScaleY * 0.5,
      duration: this.deathDurationMs,
      ease: 'Power2',
    })
  }

  private restorePlayer(renderedPlayer: RenderedPlayer): void {
    this.scene.tweens.killTweensOf(renderedPlayer.sprite)
    renderedPlayer.sprite
      .setAlpha(1)
      .setAngle(0)
      .setScale(renderedPlayer.baseScaleX, renderedPlayer.baseScaleY)

    renderedPlayer.dying = false
  }

  private rememberPlayerState(
    renderedPlayer: RenderedPlayer,
    player: Player,
  ): void {
    renderedPlayer.lastPosition = { ...player.position }
  }

  private removeMissingPlayers(visiblePlayerIds: ReadonlySet<Player['id']>): void {
    for (const [playerId, renderedPlayer] of this.players) {
      if (visiblePlayerIds.has(playerId)) {
        continue
      }

      this.destroyPlayer(renderedPlayer)
      this.players.delete(playerId)
    }
  }

  private destroyPlayer(renderedPlayer: RenderedPlayer): void {
    this.scene.tweens.killTweensOf(renderedPlayer.sprite)
    renderedPlayer.sprite.destroy()
  }

  private createAnimations(): void {
    const texture = this.scene.textures.get(this.textureKey)
    const source = texture.getSourceImage() as { width: number; height: number }

    for (const [row, direction] of DIRECTIONS.entries()) {
      for (let column = 0; column < FRAME_COLUMNS; column += 1) {
        const frameName = this.frameName(direction, column)

        if (texture.has(frameName)) {
          continue
        }

        const x = Math.round((column * source.width) / FRAME_COLUMNS)
        const y = Math.round((row * source.height) / FRAME_ROWS)
        const right = Math.round(((column + 1) * source.width) / FRAME_COLUMNS)
        const bottom = Math.round(((row + 1) * source.height) / FRAME_ROWS)

        texture.add(frameName, 0, x, y, right - x, bottom - y)
      }

      const animationKey = this.animationKey(direction)

      if (!this.scene.anims.exists(animationKey)) {
        this.scene.anims.create({
          key: animationKey,
          frames: WALK_COLUMNS.map((column) => ({
            key: this.textureKey,
            frame: this.frameName(direction, column),
          })),
          frameRate: this.walkFrameRate,
          repeat: -1,
        })
      }
    }
  }

  private frameName(direction: Direction, column: number): string {
    return `${this.textureKey}-${direction}-${column}`
  }

  private animationKey(direction: Direction): string {
    return `${this.textureKey}-walk-${direction}-${this.walkFrameRate}`
  }

  private gridToWorld(coordinate: number): number {
    return (coordinate + 0.5) * this.tileSize
  }
}
