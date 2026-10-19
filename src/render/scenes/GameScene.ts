import Phaser from 'phaser'
import type { GameState } from '../../../types/GameState'
import { AudioManager } from '../audio'
import {
  PLAYER_ASSET_PATH,
  PLAYER_TEXTURE_KEY,
  PlayerRenderer,
} from '../renderers/PlayerRenderer'

export class GameScene extends Phaser.Scene {
  static readonly KEY = 'GameScene'

  private playerRenderer?: PlayerRenderer
  private audioManager?: AudioManager
  private gameState?: GameState

  constructor() {
    super({ key: GameScene.KEY })
  }

  preload(): void {
    if (!this.textures.exists(PLAYER_TEXTURE_KEY)) {
      this.load.image(PLAYER_TEXTURE_KEY, PLAYER_ASSET_PATH)
    }
  }

  create(): void {
    this.playerRenderer = new PlayerRenderer(this)
    this.audioManager = new AudioManager(this)
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.shutdown, this)
  }

  update(): void {
    if (this.gameState) {
      this.playerRenderer?.render(this.gameState)
    }
  }

  /** Called by the GameController when a new read-only state is available. */
  setGameState(gameState: GameState): void {
    this.gameState = gameState
    // Ici et non dans update() : une explosion ne dure qu'un tick et pourrait être manquée.
    this.audioManager?.update(gameState)
  }

  private shutdown(): void {
    this.playerRenderer?.destroy()
    this.playerRenderer = undefined
    this.audioManager?.destroy()
    this.audioManager = undefined
    this.gameState = undefined
  }
}
