import Phaser from 'phaser'
import type { GameState } from '../../../types/GameState'
import { AudioManager, preloadAudio } from '../audio'
import { BombRenderer, preloadBombTexture } from '../renderers/BombRenderer'
import { EnemyRenderer, preloadEnemyTexture } from '../renderers/EnemyRenderer'
import { ExplosionRenderer, preloadExplosionTexture } from '../renderers/ExplosionRenderer'
import { MapRenderer } from '../renderers/MapRenderer'
import { preloadMapTiles } from '../renderers/mapTiles'
import { ItemRenderer, preloadItemTexture } from '../renderers/ItemRenderer'
import {
  PLAYER_ASSET_PATH,
  PLAYER_TEXTURE_KEY,
  PlayerRenderer,
} from '../renderers/PlayerRenderer'

export class GameScene extends Phaser.Scene {
  static readonly KEY = 'GameScene'

  private mapRenderer?: MapRenderer
  private playerRenderer?: PlayerRenderer
  private bombRenderer?: BombRenderer
  private explosionRenderer?: ExplosionRenderer
  private itemRenderer?: ItemRenderer
  private enemyRenderer?: EnemyRenderer
  private audioManager?: AudioManager
  private gameState?: GameState

  constructor() {
    super({ key: GameScene.KEY })
  }

  preload(): void {
    if (!this.textures.exists(PLAYER_TEXTURE_KEY)) {
      this.load.image(PLAYER_TEXTURE_KEY, PLAYER_ASSET_PATH)
    }

    preloadMapTiles(this)
    preloadBombTexture(this)
    preloadExplosionTexture(this)
    preloadEnemyTexture(this)
    preloadItemTexture(this)
    preloadAudio(this)
  }

  create(): void {
    this.mapRenderer = new MapRenderer(this)
    this.playerRenderer = new PlayerRenderer(this)
    this.bombRenderer = new BombRenderer(this)
    this.explosionRenderer = new ExplosionRenderer(this)
    this.itemRenderer = new ItemRenderer(this)
    this.enemyRenderer = new EnemyRenderer(this)
    this.audioManager = new AudioManager(this)
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.shutdown, this)
  }

  update(): void {
    if (this.gameState) {
      this.mapRenderer?.render(this.gameState)
      this.playerRenderer?.render(this.gameState)
      this.bombRenderer?.render(this.gameState)
      this.explosionRenderer?.render(this.gameState)
      this.itemRenderer?.render(this.gameState)
      this.enemyRenderer?.render(this.gameState)
    }
  }

  /** Called by the GameController when a new read-only state is available. */
  setGameState(gameState: GameState): void {
    this.gameState = gameState
    // Une explosion ne reste dans l'état que pendant un tick : on la transmet dès
    // réception, pour ne pas la manquer si plusieurs états arrivent entre deux frames.
    this.explosionRenderer?.render(gameState)
    this.audioManager?.update(gameState)
  }

  private shutdown(): void {
    this.mapRenderer?.destroy()
    this.mapRenderer = undefined
    this.playerRenderer?.destroy()
    this.playerRenderer = undefined
    this.bombRenderer?.destroy()
    this.bombRenderer = undefined
    this.explosionRenderer?.destroy()
    this.explosionRenderer = undefined
    this.itemRenderer?.destroy()
    this.itemRenderer = undefined
    this.enemyRenderer?.destroy()
    this.enemyRenderer = undefined
    this.audioManager?.destroy()
    this.audioManager = undefined
    this.gameState = undefined
  }
}
