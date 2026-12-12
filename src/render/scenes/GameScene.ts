import Phaser from 'phaser'
import type { GameState } from '../../../types/GameState'
import { AudioManager, preloadAudio } from '../audio'
import { BombRenderer, preloadBombTexture } from '../renderers/BombRenderer'
import { DangerZoneRenderer } from '../renderers/DangerZoneRenderer'
import { EnemyRenderer, preloadEnemyTexture } from '../renderers/EnemyRenderer'
import { ExplosionRenderer, preloadExplosionTexture } from '../renderers/ExplosionRenderer'
import { MapRenderer } from '../renderers/MapRenderer'
import { preloadMapTiles } from '../renderers/mapTiles'
import { ItemRenderer, preloadItemTexture } from '../renderers/ItemRenderer'
import { RenderClock } from '../renderers/renderClock'
import { PlayerRenderer, preloadPlayerTextures, type PlayerLook } from '../renderers/PlayerRenderer'
import { SuddenDeathRenderer } from '../renderers/SuddenDeathRenderer'

export interface GameSceneConfig {
  /** Mode Facile : allume les cases menacées par une bombe au dernier tick. */
  readonly showDangerZones?: boolean
  /**
   * Apparence de chaque joueur, par `Player.id` : 'classic' (par défaut) ou
   * 'alt' (seconde planche). Transmise telle quelle au PlayerRenderer.
   */
  readonly playerLooks?: Readonly<Record<string, PlayerLook>>
}

export class GameScene extends Phaser.Scene {
  static readonly KEY = 'GameScene'

  private mapRenderer?: MapRenderer
  private playerRenderer?: PlayerRenderer
  private bombRenderer?: BombRenderer
  private explosionRenderer?: ExplosionRenderer
  private itemRenderer?: ItemRenderer
  private enemyRenderer?: EnemyRenderer
  private dangerZoneRenderer?: DangerZoneRenderer
  private suddenDeathRenderer?: SuddenDeathRenderer
  private audioManager?: AudioManager
  private gameState?: GameState
  private paused = false
  /** Temps des renderers : celui de la scène, moins le temps passé en pause. */
  private renderClock = new RenderClock()
  private readonly renderNow = (): number => this.renderClock.now(this.time.now)

  constructor(private readonly config: GameSceneConfig = {}) {
    super({ key: GameScene.KEY })
  }

  preload(): void {
    preloadPlayerTextures(this)
    preloadMapTiles(this)
    preloadBombTexture(this)
    preloadExplosionTexture(this)
    preloadEnemyTexture(this)
    preloadItemTexture(this)
    preloadAudio(this)
  }

  create(): void {
    this.renderClock = new RenderClock()
    const now = this.renderNow
    this.mapRenderer = new MapRenderer(this, { now })
    this.playerRenderer = new PlayerRenderer(this, {
      now,
      ...(this.config.playerLooks ? { playerLooks: this.config.playerLooks } : {}),
    })
    this.bombRenderer = new BombRenderer(this, { now })
    this.explosionRenderer = new ExplosionRenderer(this, { now })
    this.itemRenderer = new ItemRenderer(this, { now })
    this.enemyRenderer = new EnemyRenderer(this, { now })
    if (this.config.showDangerZones) this.dangerZoneRenderer = new DangerZoneRenderer(this, { now })
    // Mort subite : annoncée à tous les niveaux, pas seulement en mode Facile.
    this.suddenDeathRenderer = new SuddenDeathRenderer(this, { now })
    this.audioManager = new AudioManager(this)
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.shutdown, this)
  }

  update(): void {
    // En pause, on ne redessine rien. Les renderers lisent l'horloge de rendu, qui
    // exclut la pause : `time.now` continue d'avancer même avec `time.paused`
    // (Phaser 4), et les animations sauteraient sinon à leur état final à la reprise.
    if (this.gameState && !this.paused) {
      this.mapRenderer?.render(this.gameState)
      this.dangerZoneRenderer?.render(this.gameState)
      this.suddenDeathRenderer?.render(this.gameState)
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
    // Une explosion, comme la raison du retrait d'un bonus (`removedItems`), ne reste
    // dans l'état que pendant un tick : on les transmet dès réception, pour ne pas les
    // manquer si plusieurs états arrivent entre deux frames. Rendre de nouveau le même
    // état à la frame suivante ne rejoue rien : le bonus retiré n'est plus suivi.
    this.explosionRenderer?.render(gameState)
    this.itemRenderer?.render(gameState)
    // Une case annoncée devient mur d'un état à l'autre : la chute part dès réception.
    this.suddenDeathRenderer?.render(gameState)
    this.audioManager?.update(gameState)
  }

  /**
   * Fige (ou relance) la scène pendant la pause du GameController : horloge,
   * tweens et animations de sprites arrêtés, rendu suspendu, musique baissée.
   * À n'appeler qu'une fois la scène créée.
   */
  setPaused(paused: boolean): void {
    this.paused = paused
    this.time.paused = paused
    if (paused) this.renderClock.pause(this.time.now)
    else this.renderClock.resume(this.time.now)
    if (paused) {
      this.tweens.pauseAll()
      this.anims.pauseAll()
    } else {
      this.tweens.resumeAll()
      this.anims.resumeAll()
    }
    this.audioManager?.setDucked(paused)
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
    this.dangerZoneRenderer?.destroy()
    this.dangerZoneRenderer = undefined
    this.suddenDeathRenderer?.destroy()
    this.suddenDeathRenderer = undefined
    this.audioManager?.destroy()
    this.audioManager = undefined
    this.gameState = undefined
    this.paused = false
  }
}
