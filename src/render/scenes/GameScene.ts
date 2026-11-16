import Phaser from 'phaser'
import type { GameState } from '../../../types/GameState'
import { KeyboardInput, type PlayerIntents } from '../input'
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
  private gameState?: GameState
  private keyboardInput?: KeyboardInput
  private playerIntents?: PlayerIntents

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
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.shutdown, this)
    // Les intentions sont transmises à qui setPlayerIntents() a désigné, s'il y en a un.
    this.keyboardInput = new KeyboardInput(this, {
      onPlayerMove: (direction) => this.playerIntents?.onPlayerMove(direction),
      onPlaceBomb: () => this.playerIntents?.onPlaceBomb(),
    })
  }

  update(): void {
    this.keyboardInput?.update()

    if (this.gameState) {
      this.playerRenderer?.render(this.gameState)
      this.bombRenderer?.render(this.gameState)
      this.explosionRenderer?.render(this.gameState)
    }
  }

  /** Called by the GameController when a new read-only state is available. */
  setGameState(gameState: GameState): void {
    this.gameState = gameState
  }

  /**
   * Indique à qui transmettre les intentions du clavier, par exemple
   * `controllerIntents(controller, idDuJoueurLocal)` depuis <BomberGame />.
   * Sans destinataire, les touches sont ignorées.
   */
  setPlayerIntents(intents: PlayerIntents | undefined): void {
    this.playerIntents = intents
  }

  private shutdown(): void {
    this.keyboardInput?.destroy()
    this.keyboardInput = undefined
    this.playerRenderer?.destroy()
    this.playerRenderer = undefined
    this.bombRenderer?.destroy()
    this.bombRenderer = undefined
    this.explosionRenderer?.destroy()
    this.explosionRenderer = undefined
    this.gameState = undefined
  }
}
