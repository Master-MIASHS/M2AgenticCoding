import type Phaser from 'phaser'
import type { Bomb } from '../../../types/Bomb'
import type { BotEntity } from '../../../types/BotStrategy'
import { TileType, type GameMap } from '../../../types/Map'
import type { Player } from '../../../types/Player'
import type { Position } from '../../../types/Position'
import { clamp01, interpolate } from './animationMath'
import { DEFAULT_TILE_SIZE, gridToWorld } from './gridPosition'
import { usePixelArtFiltering } from './pixelArt'

export const ENEMY_TEXTURE_KEY = 'enemies'
export const ENEMY_ASSET_PATH = '/assets/enemies.png'
export const ENEMY_FRAME_SIZE = 32

/**
 * Disposition de public/assets/enemies.png (voir src/render/sprites/enemies.mjs) :
 * une ligne par allure d'ennemi, tournée vers la droite ; colonnes 0-1 pour
 * l'attente, 2-5 pour le déplacement, 6-7 pour l'action propre au type ; dernière
 * ligne pour le nuage de disparition.
 */
const SHEET_COLUMNS = 8
export const ENEMY_ROWS = {
  slime: 0,
  ghost: 1,
  tracker: 2,
  bomber: 3,
  sprinter: 4,
  gardien: 5,
  unknown: 6,
} as const
const POOF_ROW = 7
const IDLE_COLUMNS = [0, 1]
const MOVE_COLUMNS = [2, 3, 4, 5]
const ACTION_COLUMNS = [6, 7]
const POOF_STEPS = 5

export type EnemyLook = keyof typeof ENEMY_ROWS

/** Durée de chaque frame d'attente, en ms. */
const IDLE_FRAME_MS = 420

/** Durée de chaque frame d'action, en ms. */
const ACTION_FRAME_MS = 140

/** Durée de chaque étape du nuage de disparition, en ms. */
const POOF_STEP_MS = 90

/** Part de l'intervalle entre deux déplacements consacrée à glisser vers la case suivante. */
const SLIDE_SHARE = 0.9

/** Au-delà de cette distance, en cases, l'ennemi est replacé d'un coup (téléportation). */
const MAX_SLIDE_CELLS = 3

/** Opacité du Ghost quand il traverse un mur destructible. */
const PHASING_ALPHA = 0.6

/** Au-dessus du sol, des bonus et des bombes ; sous les explosions et les joueurs. */
const DEFAULT_DEPTH = 5.5

/** Champs de types/BotStrategy.ts (`BotEntity`) lus par le rendu, en lecture seule. */
export type RenderableEnemy = Readonly<Pick<BotEntity, 'id' | 'type' | 'position' | 'alive'>>

/**
 * Partie de l'état lue par l'EnemyRenderer. Tous les champs sont optionnels :
 * `enemies` n'existe dans le GameState qu'à partir de #207, et un état sans
 * ennemis ne dessine rien. Les bombes, les joueurs et la carte ne servent qu'aux
 * réactions visuelles des ennemis.
 */
export type EnemyRenderState = object & {
  readonly enemies?: readonly RenderableEnemy[]
  readonly bombs?: readonly Readonly<Pick<Bomb, 'id' | 'ownerId'>>[]
  readonly players?: readonly Readonly<Pick<Player, 'position' | 'alive'>>[]
  readonly map?: Readonly<Pick<GameMap, 'tiles'>>
}

export interface EnemyRendererOptions {
  readonly textureKey?: string
  readonly tileSize?: number
  readonly depth?: number
  /** Durée du glissement tant que le rythme d'un ennemi est inconnu, en ms. */
  readonly defaultSlideMs?: number
  /** Bornes de la durée d'un glissement, en ms. */
  readonly minSlideMs?: number
  readonly maxSlideMs?: number
  /** Distance, en cases, à laquelle un joueur met le Tracker en alerte ; 0 la désactive. */
  readonly alertRange?: number
  /** Distance, en cases, à laquelle un joueur fait lever son bouclier au Gardien ; 0 la désactive. */
  readonly guardRange?: number
  /**
   * Ennemis à afficher dans l'état ; par défaut `state.enemies`. Permet de
   * brancher un adaptateur si les ennemis arrivent par un autre champ.
   */
  readonly selectEnemies?: (state: EnemyRenderState) => readonly RenderableEnemy[]
}

interface Point {
  x: number
  y: number
}

interface RenderedEnemy {
  readonly sprite: Phaser.GameObjects.Sprite
  readonly look: EnemyLook
  /** Décalage propre à chaque ennemi, pour qu'ils ne respirent pas tous ensemble. */
  readonly phaseOffsetMs: number
  cell: Position
  from: Point
  to: Point
  slideStartedAt: number
  slideDurationMs: number
  lastMovedAt?: number
  facingLeft: boolean
  /** Le glissement en cours couvre plusieurs cases d'un coup (sprint). */
  dashing: boolean
  /** Moment d'un atterrissage (Slime) ou d'un lancer de bombe (Bomber). */
  actionStartedAt?: number
  /** Moment où l'ennemi a commencé à disparaître. */
  vanishingSince?: number
  /** Disparition terminée : le sprite est détruit, même si l'ennemi mort reste dans l'état. */
  gone: boolean
}

/** Allure à afficher pour un type d'ennemi ; un type inconnu prend l'allure générique. */
export function enemyLook(type: string): EnemyLook {
  return type !== 'unknown' && Object.prototype.hasOwnProperty.call(ENEMY_ROWS, type)
    ? (type as EnemyLook)
    : 'unknown'
}

/** À appeler dans le preload() de la scène, avant de créer l'EnemyRenderer. */
export function preloadEnemyTexture(scene: Phaser.Scene, textureKey = ENEMY_TEXTURE_KEY): void {
  if (!scene.textures.exists(textureKey)) {
    scene.load.spritesheet(textureKey, ENEMY_ASSET_PATH, {
      frameWidth: ENEMY_FRAME_SIZE,
      frameHeight: ENEMY_FRAME_SIZE,
    })
  }
}

/**
 * Affiche les ennemis (personnages non jouables) : un sprite par ennemi, selon
 * son `id`, avec l'allure de son `type`.
 *
 * Les déplacements sont fluides : quand le Core change la case d'un ennemi, le
 * sprite glisse de sa position affichée vers la nouvelle case, sur une durée calée
 * sur le rythme observé de ses déplacements. Chaque type a aussi ses réactions :
 * le Slime s'étale en atterrissant, le Ghost devient translucide dans un mur
 * destructible, le Tracker s'alarme quand un joueur approche, le Bomber lance ses
 * bombes, le Sprinter fonce quand il franchit plusieurs cases d'un coup, et le
 * Gardien lève son bouclier face à un joueur proche. Un ennemi mort, ou sorti de
 * l'état, disparaît dans un petit nuage.
 *
 * Le renderer ne décide d'aucune règle : positions, morts et bombes viennent de
 * l'état ; seules les animations ont une durée propre, purement visuelle. render()
 * doit être appelé à chaque frame, par exemple depuis la scène de jeu :
 *
 *   preload() : preloadEnemyTexture(this)
 *   create()  : this.enemyRenderer = new EnemyRenderer(this)
 *   update()  : this.enemyRenderer.render(gameState)
 *   à l'arrêt : this.enemyRenderer.destroy()
 */
export class EnemyRenderer {
  private readonly enemies = new Map<string, RenderedEnemy>()
  private readonly knownBombIds = new Set<string>()
  private readonly textureKey: string
  private readonly tileSize: number
  private readonly depth: number
  private readonly defaultSlideMs: number
  private readonly minSlideMs: number
  private readonly maxSlideMs: number
  private readonly alertRange: number
  private readonly guardRange: number
  private readonly selectEnemies: (state: EnemyRenderState) => readonly RenderableEnemy[]

  constructor(
    private readonly scene: Phaser.Scene,
    options: EnemyRendererOptions = {},
  ) {
    this.textureKey = options.textureKey ?? ENEMY_TEXTURE_KEY
    this.tileSize = options.tileSize ?? DEFAULT_TILE_SIZE
    this.depth = options.depth ?? DEFAULT_DEPTH
    this.defaultSlideMs = options.defaultSlideMs ?? 400
    this.minSlideMs = options.minSlideMs ?? 120
    this.maxSlideMs = options.maxSlideMs ?? 900
    this.alertRange = options.alertRange ?? 3
    this.guardRange = options.guardRange ?? 2
    this.selectEnemies = options.selectEnemies ?? ((state) => state.enemies ?? [])

    usePixelArtFiltering(scene, this.textureKey)
  }

  render(state: EnemyRenderState): void {
    const now = this.scene.time.now
    const visibleEnemyIds = new Set<string>()

    for (const enemy of this.selectEnemies(state)) {
      visibleEnemyIds.add(enemy.id)
      const renderedEnemy = this.enemies.get(enemy.id) ?? this.createEnemy(enemy, now)
      if (!enemy.alive) {
        renderedEnemy.vanishingSince ??= now
      } else if (!samePosition(renderedEnemy.cell, enemy.position)) {
        this.startSlide(renderedEnemy, enemy.position, now)
      }
    }

    this.noticeNewBombs(state, now)

    for (const [enemyId, renderedEnemy] of this.enemies) {
      const visible = visibleEnemyIds.has(enemyId)
      if (!visible) {
        // Sorti de l'état : il disparaît là où il se trouvait.
        renderedEnemy.vanishingSince ??= now
      }
      if (!renderedEnemy.gone && this.updateEnemy(renderedEnemy, state, now)) {
        renderedEnemy.sprite.destroy()
        renderedEnemy.gone = true
      }
      if (renderedEnemy.gone && !visible) {
        this.enemies.delete(enemyId)
      }
    }
  }

  destroy(): void {
    for (const renderedEnemy of this.enemies.values()) {
      if (!renderedEnemy.gone) {
        renderedEnemy.sprite.destroy()
      }
    }

    this.enemies.clear()
    this.knownBombIds.clear()
  }

  private createEnemy(enemy: RenderableEnemy, now: number): RenderedEnemy {
    const look = enemyLook(enemy.type)
    const center = this.cellCenter(enemy.position)
    const sprite = this.scene.add.sprite(
      center.x,
      center.y,
      this.textureKey,
      ENEMY_ROWS[look] * SHEET_COLUMNS + IDLE_COLUMNS[0],
    )

    sprite.setDepth(this.depth)
    sprite.setDisplaySize(this.tileSize, this.tileSize)

    const renderedEnemy: RenderedEnemy = {
      sprite,
      look,
      phaseOffsetMs: ((enemy.position.x * 5 + enemy.position.y * 3) % 7) * (IDLE_FRAME_MS / 7),
      cell: { ...enemy.position },
      from: center,
      to: center,
      slideStartedAt: now,
      slideDurationMs: 0,
      facingLeft: false,
      dashing: false,
      gone: false,
    }
    this.enemies.set(enemy.id, renderedEnemy)
    return renderedEnemy
  }

  /** Fait glisser l'ennemi de sa position affichée vers sa nouvelle case. */
  private startSlide(renderedEnemy: RenderedEnemy, cell: Position, now: number): void {
    const dx = cell.x - renderedEnemy.cell.x
    const dy = cell.y - renderedEnemy.cell.y
    const cells = Math.abs(dx) + Math.abs(dy)

    // Le glissement dure presque tout l'intervalle entre deux déplacements : l'ennemi
    // avance sans à-coups, à la vitesse que lui donne le Core.
    const interval =
      renderedEnemy.lastMovedAt === undefined ? undefined : now - renderedEnemy.lastMovedAt
    const duration =
      interval === undefined
        ? this.defaultSlideMs
        : Math.min(this.maxSlideMs, Math.max(this.minSlideMs, interval * SLIDE_SHARE))

    renderedEnemy.from = positionAt(renderedEnemy, now)
    renderedEnemy.to = this.cellCenter(cell)
    renderedEnemy.slideStartedAt = now
    renderedEnemy.slideDurationMs = cells > MAX_SLIDE_CELLS ? 0 : duration
    renderedEnemy.lastMovedAt = now
    renderedEnemy.dashing = cells >= 2 && cells <= MAX_SLIDE_CELLS
    renderedEnemy.cell = { ...cell }
    if (dx !== 0) {
      renderedEnemy.facingLeft = dx < 0
    }
  }

  /** Une bombe qui apparaît au nom d'un ennemi : il vient de la lancer. */
  private noticeNewBombs(state: EnemyRenderState, now: number): void {
    for (const bomb of state.bombs ?? []) {
      if (this.knownBombIds.has(bomb.id)) {
        continue
      }
      this.knownBombIds.add(bomb.id)
      const thrower = this.enemies.get(bomb.ownerId)
      if (thrower && thrower.look === 'bomber') {
        thrower.actionStartedAt = now
      }
    }
  }

  /** Met à jour position et frame ; renvoie true quand l'ennemi a fini de disparaître. */
  private updateEnemy(renderedEnemy: RenderedEnemy, state: EnemyRenderState, now: number): boolean {
    const { sprite } = renderedEnemy

    if (renderedEnemy.vanishingSince !== undefined) {
      const step = Math.floor((now - renderedEnemy.vanishingSince) / POOF_STEP_MS)
      if (step >= POOF_STEPS) {
        return true
      }
      sprite.setAlpha(1)
      sprite.setFrame(POOF_ROW * SHEET_COLUMNS + step)
      return false
    }

    const progress = slideProgress(renderedEnemy, now)
    const position = positionAt(renderedEnemy, now)
    sprite.setPosition(position.x, position.y)
    sprite.setFlipX(renderedEnemy.facingLeft)

    const sliding = progress < 1
    if (!sliding && renderedEnemy.look === 'slime' && renderedEnemy.slideDurationMs > 0) {
      // Le Slime s'étale en touchant le sol, à la fin de chaque bond.
      const landedAt = renderedEnemy.slideStartedAt + renderedEnemy.slideDurationMs
      if ((renderedEnemy.actionStartedAt ?? -Infinity) < landedAt) {
        renderedEnemy.actionStartedAt = landedAt
      }
    }

    // Translucide tant que le Ghost chevauche visuellement un mur destructible.
    const shownCell = {
      x: Math.round(position.x / this.tileSize - 0.5),
      y: Math.round(position.y / this.tileSize - 0.5),
    }
    const phasing = renderedEnemy.look === 'ghost' && this.isInDestructibleWall(state, shownCell)
    sprite.setAlpha(phasing ? PHASING_ALPHA : 1)
    sprite.setFrame(
      ENEMY_ROWS[renderedEnemy.look] * SHEET_COLUMNS +
        this.column(renderedEnemy, state, now, progress, phasing),
    )
    return false
  }

  /** Colonne de la planche : action, déplacement ou attente. */
  private column(
    renderedEnemy: RenderedEnemy,
    state: EnemyRenderState,
    now: number,
    progress: number,
    phasing: boolean,
  ): number {
    const elapsedSinceAction =
      renderedEnemy.actionStartedAt === undefined ? Infinity : now - renderedEnemy.actionStartedAt
    const timedAction = elapsedSinceAction >= 0 && elapsedSinceAction < ACTION_COLUMNS.length * ACTION_FRAME_MS
    if (timedAction) {
      return ACTION_COLUMNS[Math.floor(elapsedSinceAction / ACTION_FRAME_MS)]
    }

    const sliding = progress < 1
    const looping =
      phasing ||
      (sliding && renderedEnemy.dashing && renderedEnemy.look === 'sprinter') ||
      (renderedEnemy.look === 'tracker' && this.playerWithin(state, renderedEnemy.cell, this.alertRange)) ||
      (renderedEnemy.look === 'gardien' && this.playerWithin(state, renderedEnemy.cell, this.guardRange))
    if (looping) {
      return ACTION_COLUMNS[Math.floor(now / ACTION_FRAME_MS) % ACTION_COLUMNS.length]
    }

    if (sliding) {
      // Un cycle de marche complet par case parcourue.
      const step = Math.min(MOVE_COLUMNS.length - 1, Math.floor(progress * MOVE_COLUMNS.length))
      return MOVE_COLUMNS[step]
    }

    const idleStep = Math.floor((now + renderedEnemy.phaseOffsetMs) / IDLE_FRAME_MS)
    return IDLE_COLUMNS[idleStep % IDLE_COLUMNS.length]
  }

  private isInDestructibleWall(state: EnemyRenderState, cell: Position): boolean {
    return state.map?.tiles[cell.y]?.[cell.x] === TileType.WALL_DESTRUCTIBLE
  }

  /** Un joueur vivant se trouve-t-il à `range` cases ou moins ? Réaction purement visuelle. */
  private playerWithin(state: EnemyRenderState, cell: Position, range: number): boolean {
    return (
      range > 0 &&
      (state.players ?? []).some(
        (player) =>
          player.alive &&
          Math.abs(player.position.x - cell.x) + Math.abs(player.position.y - cell.y) <= range,
      )
    )
  }

  private cellCenter(cell: Position): Point {
    return { x: gridToWorld(cell.x, this.tileSize), y: gridToWorld(cell.y, this.tileSize) }
  }
}

function samePosition(a: Position, b: Position): boolean {
  return a.x === b.x && a.y === b.y
}

/** Avancement du glissement en cours, de 0 à 1 ; 1 quand l'ennemi est arrivé. */
function slideProgress(renderedEnemy: RenderedEnemy, now: number): number {
  return renderedEnemy.slideDurationMs > 0
    ? clamp01((now - renderedEnemy.slideStartedAt) / renderedEnemy.slideDurationMs)
    : 1
}

/** Position affichée à l'instant `now`, même si aucune frame n'a été rendue depuis. */
function positionAt(renderedEnemy: RenderedEnemy, now: number): Point {
  const progress = slideProgress(renderedEnemy, now)
  return {
    x: interpolate(renderedEnemy.from.x, renderedEnemy.to.x, progress),
    y: interpolate(renderedEnemy.from.y, renderedEnemy.to.y, progress),
  }
}
