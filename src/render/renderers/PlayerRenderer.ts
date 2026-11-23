import type Phaser from 'phaser'
import type { Direction } from '../../../types/Direction'
import type { GameState } from '../../../types/GameState'
import type { Player } from '../../../types/Player'
import type { Position } from '../../../types/Position'
import { DustEffects } from './dustEffect'

export const PLAYER_TEXTURE_KEY = 'player-character'
export const PLAYER_ASSET_PATH = '/assets/player-character.png'

export interface PlayerRendererOptions {
  readonly textureKey?: string
  readonly tileSize?: number
  readonly depth?: number
  readonly walkFrameRate?: number
  readonly movementHoldMs?: number
  readonly deathDurationMs?: number
  /** Soulève de la poussière à chaque changement de case (activé par défaut). */
  readonly dust?: boolean
  /**
   * Teinte du sprite de chaque joueur, dans l'ordre de `state.players` ;
   * `NO_TINT` garde les couleurs d'origine. Par défaut, p1 garde les siennes et
   * les joueurs suivants reçoivent chacun une teinte, pour les distinguer.
   */
  readonly playerTints?: readonly number[]
}

interface RenderedPlayer {
  readonly sprite: Phaser.GameObjects.Sprite
  readonly baseScaleX: number
  readonly baseScaleY: number
  lastPosition: Position
  lastMovedAt: number
  dying: boolean
}

const DIRECTIONS: readonly Direction[] = ['down', 'left', 'right', 'up']
const FRAME_COLUMNS = 4
const FRAME_ROWS = 4
const IDLE_COLUMN = 0
const WALK_COLUMNS = [1, 2, 3, 2] as const

/** Teinte neutre de Phaser : le sprite garde ses couleurs. */
export const NO_TINT = 0xffffff

/** p1 garde ses couleurs ; p2 tire sur le rouge orangé, p3 sur le vert, p4 sur le violet. */
export const DEFAULT_PLAYER_TINTS: readonly number[] = [NO_TINT, 0xff9a7a, 0x9be89a, 0xd0a8ff]

export class PlayerRenderer {
  private readonly players = new Map<Player['id'], RenderedPlayer>()
  private readonly textureKey: string
  private readonly tileSize: number
  private readonly depth: number
  private readonly walkFrameRate: number
  private readonly movementHoldMs: number
  private readonly deathDurationMs: number
  private readonly dust: DustEffects | null
  private readonly playerTints: readonly number[]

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
    this.dust = options.dust === false ? null : new DustEffects(scene, this.tileSize)
    this.playerTints = options.playerTints ?? DEFAULT_PLAYER_TINTS

    this.createAnimations()
  }

  render(state: GameState): void {
    const visiblePlayerIds = new Set<Player['id']>()

    for (const [index, player] of state.players.entries()) {
      visiblePlayerIds.add(player.id)

      const renderedPlayer = this.players.get(player.id) ?? this.createPlayer(player, index)
      this.updatePlayer(renderedPlayer, player)
    }

    this.removeMissingPlayers(visiblePlayerIds)
  }

  destroy(): void {
    for (const renderedPlayer of this.players.values()) {
      this.destroyPlayer(renderedPlayer)
    }

    this.players.clear()
    this.dust?.destroy()
  }

  private createPlayer(player: Player, index: number): RenderedPlayer {
    const sprite = this.scene.add.sprite(
      this.gridToWorld(player.position.x),
      this.gridToWorld(player.position.y),
      this.textureKey,
      this.frameName(player.direction, IDLE_COLUMN),
    )

    sprite.setDepth(this.depth)
    sprite.setDisplaySize(this.tileSize, this.tileSize)

    // Une teinte par joueur, pour distinguer p1 et p2 qui partagent le même sprite.
    const tints = this.playerTints
    const tint = tints.length > 0 ? tints[index % tints.length] : NO_TINT
    if (tint !== NO_TINT) {
      sprite.setTint(tint)
    }

    const renderedPlayer: RenderedPlayer = {
      sprite,
      baseScaleX: sprite.scaleX,
      baseScaleY: sprite.scaleY,
      lastPosition: { ...player.position },
      lastMovedAt: Number.NEGATIVE_INFINITY,
      dying: false,
    }

    this.players.set(player.id, renderedPlayer)
    return renderedPlayer
  }

  private updatePlayer(renderedPlayer: RenderedPlayer, player: Player): void {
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
      // Aux pieds, sur la case d'arrivée : le sprite y saute sans trajet, la
      // poussière doit donc naître là pour rester collée au personnage, puis
      // traîner vers la case quittée. Jamais à l'apparition (la position de départ
      // est mémorisée à la création) ni après la mort (on est sorti plus haut).
      this.dust?.spawn(player.position, player.direction)
    }

    const inferredMovement =
      positionChanged ||
      this.scene.time.now - renderedPlayer.lastMovedAt <= this.movementHoldMs

    if (inferredMovement) {
      this.playWalk(sprite, player.direction)
    } else {
      this.showIdle(sprite, player.direction)
    }

    this.rememberPlayerState(renderedPlayer, player)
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
