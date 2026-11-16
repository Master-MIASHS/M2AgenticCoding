import Phaser from 'phaser'
import type { GameState } from '../../../types/GameState'
import { AudioManager } from '../audio'
import { BombRenderer, preloadBombTexture } from '../renderers/BombRenderer'
import { ExplosionRenderer, preloadExplosionTexture } from '../renderers/ExplosionRenderer'
import {
  PLAYER_ASSET_PATH,
  PLAYER_TEXTURE_KEY,
  PlayerRenderer,
} from '../renderers/PlayerRenderer'

export class GameScene extends Phaser.Scene {
  static readonly KEY = 'GameScene'

  private playerRenderer?: PlayerRenderer
  private bombRenderer?: BombRenderer
  private explosionRenderer?: ExplosionRenderer
  private audioManager?: AudioManager
  private gameState?: GameState

  constructor() {
    super({ key: GameScene.KEY })
  }

  preload(): void {
    if (!this.textures.exists(PLAYER_TEXTURE_KEY)) {
      this.load.image(PLAYER_TEXTURE_KEY, PLAYER_ASSET_PATH)
    }

    preloadBombTexture(this)
    preloadExplosionTexture(this)
  }

  create(): void {
    this.playerRenderer = new PlayerRenderer(this)
    this.bombRenderer = new BombRenderer(this)
    this.explosionRenderer = new ExplosionRenderer(this)
    this.audioManager = new AudioManager(this)
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.shutdown, this)
  }

  update(): void {
    if (this.gameState) {
      this.playerRenderer?.render(this.gameState)
      this.bombRenderer?.render(this.gameState)
      this.explosionRenderer?.render(this.gameState)
    }
  }

  /** Called by the GameController when a new read-only state is available. */
  setGameState(gameState: GameState): void {
    this.gameState = gameState
    // Pas dans update() : une explosion ne dure qu'un tick et serait manquée.
    this.audioManager?.update(gameState)
  }

  private shutdown(): void {
    this.playerRenderer?.destroy()
    this.playerRenderer = undefined
    this.bombRenderer?.destroy()
    this.bombRenderer = undefined
    this.explosionRenderer?.destroy()
    this.explosionRenderer = undefined
    this.audioManager?.destroy()
    this.audioManager = undefined
    this.gameState = undefined
  }
}
