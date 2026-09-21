import type Phaser from 'phaser'

export const PLAYER_TEXTURE_KEY = 'player-character'
export const PLAYER_ASSET_PATH = '/assets/player-character.png'

export const PLAYER_ANIMATION_KEYS = {
  DOWN: 'walk-down',
  UP: 'walk-up',
  LEFT: 'walk-left',
  RIGHT: 'walk-right',
} as const

export type PlayerId = string | number
export type RenderDirection = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT'

/**
 * Temporary read-only projection of the fields required by Phaser.
 * Replace it with the shared Player/GameState types when the Core contracts land.
 */
export interface RenderablePlayer {
  readonly id: PlayerId
  readonly position: Readonly<{
    x: number
    y: number
  }>
  readonly direction: RenderDirection
  readonly alive: boolean
  readonly moving?: boolean
}

export interface PlayerRenderState {
  readonly players: readonly RenderablePlayer[]
}

export interface PlayerRendererOptions {
  readonly textureKey?: string
  readonly tileSize?: number
  readonly depth?: number
  readonly walkFrameRate?: number
  readonly movementHoldMs?: number
  readonly deathDurationMs?: number
}

interface RenderedPlayer {
  readonly sprite: Phaser.GameObjects.Sprite
  readonly baseScaleX: number
  readonly baseScaleY: number
  lastPosition: {
    x: number
    y: number
  }
  lastDirection: RenderDirection
  lastMovedAt: number
  dying: boolean
}

const DIRECTIONS: readonly RenderDirection[] = ['DOWN', 'LEFT', 'RIGHT', 'UP']
const FRAME_COLUMNS = 4
const FRAME_ROWS = 4
const IDLE_COLUMN = 0
const WALK_COLUMNS = [1, 2, 3, 2] as const

export class PlayerRenderer {
  private readonly players = new Map<PlayerId, RenderedPlayer>()
  private readonly textureKey: string
  private readonly tileSize: number
  private readonly depth: number
  private readonly walkFrameRate: number
  private readonly movementHoldMs: number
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
    this.deathDurationMs = options.deathDurationMs ?? 500

    this.createAnimations()
  }

  render(state: PlayerRenderState): void {
    const visiblePlayerIds = new Set<PlayerId>()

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

  private createPlayer(player: RenderablePlayer): RenderedPlayer {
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
      lastDirection: player.direction,
      lastMovedAt: Number.NEGATIVE_INFINITY,
      dying: false,
    }

    this.players.set(player.id, renderedPlayer)
    return renderedPlayer
  }

  private updatePlayer(renderedPlayer: RenderedPlayer, player: RenderablePlayer): void {
    const { sprite } = renderedPlayer
    const positionChanged =
      renderedPlayer.lastPosition.x !== player.position.x ||
      renderedPlayer.lastPosition.y !== player.position.y

    sprite.setPosition(
      this.gridToWorld(player.position.x),
      this.gridToWorld(player.position.y),
    )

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
      this.scene.time.now - renderedPlayer.lastMovedAt <= this.movementHoldMs
    const isMoving = player.moving ?? inferredMovement

    if (isMoving) {
      this.playWalk(sprite, player.direction)
    } else {
      this.showIdle(sprite, player.direction)
    }

    this.rememberPlayerState(renderedPlayer, player)
  }

  private playWalk(sprite: Phaser.GameObjects.Sprite, direction: RenderDirection): void {
    const animationKey = PLAYER_ANIMATION_KEYS[direction]

    if (sprite.anims.currentAnim?.key !== animationKey || !sprite.anims.isPlaying) {
      sprite.play(animationKey)
    }
  }

  private showIdle(sprite: Phaser.GameObjects.Sprite, direction: RenderDirection): void {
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
    player: RenderablePlayer,
  ): void {
    renderedPlayer.lastPosition = { ...player.position }
    renderedPlayer.lastDirection = player.direction
  }

  private removeMissingPlayers(visiblePlayerIds: ReadonlySet<PlayerId>): void {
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

      const animationKey = PLAYER_ANIMATION_KEYS[direction]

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

  private frameName(direction: RenderDirection, column: number): string {
    return `${this.textureKey}-${direction.toLowerCase()}-${column}`
  }

  private gridToWorld(coordinate: number): number {
    return (coordinate + 0.5) * this.tileSize
  }
}
