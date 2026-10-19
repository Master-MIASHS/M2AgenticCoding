import type Phaser from 'phaser'
import type { Position } from '../../../types/Position'
import { ObservedDespawnDurations } from '../adapters/despawnDuration'
import { clamp01, interpolate } from './animationMath'
import { DEFAULT_TILE_SIZE, gridToWorld } from './gridPosition'
import { usePixelArtFiltering } from './pixelArt'

export const ITEM_TEXTURE_KEY = 'items'
export const ITEM_ASSET_PATH = '/assets/items.png'
export const ITEM_FRAME_SIZE = 32

/**
 * Disposition de public/assets/items.png (voir src/render/sprites/items.mjs) :
 * une ligne par icône ; colonne 0 au repos, colonnes 1 à 3 pour le reflet ;
 * dernière ligne pour l'éclat de disparition.
 */
const SHEET_COLUMNS = 4
const SHINE_COLUMNS = [1, 2, 3]
const VANISH_ROW = 7
const VANISH_STEPS = 4
export const ITEM_ICON_ROWS = {
  heart: 0,
  bombCapacity: 1,
  bombRange: 2,
  speed: 3,
  shield: 4,
  kick: 5,
  unknown: 6,
} as const

export type ItemIcon = keyof typeof ITEM_ICON_ROWS

/** Icône associée à chaque `Effect.stat` du catalogue de Bombs/Objects. */
const ICON_BY_STAT = new Map<string, ItemIcon>([
  ['health', 'heart'],
  ['bombCapacity', 'bombCapacity'],
  ['bombRange', 'bombRange'],
  ['speed', 'speed'],
  ['shield', 'shield'],
])

/** Icône associée à chaque capacité (`Effect.value` quand `stat` vaut 'ability'). */
const ICON_BY_ABILITY = new Map<string, ItemIcon>([['canKickBombs', 'kick']])

/** Durée du « pop » d'apparition, en ms. */
const APPEAR_DURATION_MS = 240

/** Période du flottement, en ms. */
const BOB_PERIOD_MS = 1400

/** Un reflet traverse le jeton toutes les SHINE_PERIOD_MS, à raison de SHINE_STEP_MS par frame. */
const SHINE_PERIOD_MS = 2600
const SHINE_STEP_MS = 70

/** Part de la durée de vie écoulée à partir de laquelle le bonus clignote. */
const BLINK_FROM_PROGRESS = 0.6

/** Période du clignotement, en ms : quand il commence, puis juste avant la disparition. */
const BLINK_PERIOD_MS = { start: 420, end: 120 }

/** Opacité du bonus pendant la moitié « éteinte » du clignotement. */
const BLINK_ALPHA = 0.35

/** Durée de chaque étape de l'éclat de disparition, en ms. */
const VANISH_STEP_MS = 70

/** Sous les bombes, les explosions et les joueurs. */
const DEFAULT_DEPTH = 4

/**
 * Champs d'un bonus lus par le rendu, en lecture seule.
 * TODO(Bombs/Objects) : remplacer par
 * Readonly<Pick<Item, 'id' | 'position' | 'itemType' | 'effect' | 'despawnTimer'>>
 * dès que types/Item.ts (#106) sera sur main ; ces champs en sont un sous-ensemble
 * compatible.
 */
export interface RenderableItem {
  readonly id: string
  readonly position: Readonly<Position>
  readonly itemType: string
  readonly effect?: Readonly<{ stat: string; value?: number | string }>
  readonly despawnTimer?: number
}

/**
 * Partie de l'état lue par l'ItemRenderer. `items` est optionnel : un GameState
 * sans bonus convient aussi. L'intersection avec `object` évite que TypeScript
 * refuse un tel état faute de champ en commun.
 */
export type ItemRenderState = object & {
  readonly items?: readonly RenderableItem[]
}

export interface ItemRendererOptions {
  readonly textureKey?: string
  readonly tileSize?: number
  readonly depth?: number
  /**
   * Durée de vie d'un bonus, dans l'unité de `despawnTimer`, si le Core l'expose.
   * À défaut, elle est estimée pour chaque bonus (voir adapters/despawnDuration.ts).
   */
  readonly despawnDuration?: number
}

interface RenderedItem {
  readonly sprite: Phaser.GameObjects.Sprite
  readonly row: number
  readonly baseScaleX: number
  readonly baseScaleY: number
  readonly appearedAt: number
  /** Décalage propre à chaque bonus, pour qu'ils ne flottent ni ne brillent tous ensemble. */
  readonly phaseOffsetMs: number
  lastRenderedAt: number
  /** Avancement dans la période de clignotement, de 0 à 1. */
  blinkPhase: number
  /** Centre de la case du bonus, en pixels monde, là où jouer l'éclat de disparition. */
  centerX: number
  centerY: number
}

/** Éclat joué sur la case d'un bonus qui vient de quitter l'état. */
interface Vanish {
  readonly sprite: Phaser.GameObjects.Sprite
  readonly startedAt: number
}

/**
 * Icône à afficher pour un bonus, choisie d'après ses données : le cœur, puis
 * l'effet du catalogue de Bombs/Objects, et « unknown » pour tout effet encore
 * inconnu du rendu.
 */
export function itemIcon(item: Pick<RenderableItem, 'itemType' | 'effect'>): ItemIcon {
  if (item.itemType === 'heart') {
    return 'heart'
  }

  const stat = item.effect?.stat
  if (stat === 'ability') {
    return ICON_BY_ABILITY.get(String(item.effect?.value)) ?? 'unknown'
  }

  return (stat !== undefined && ICON_BY_STAT.get(stat)) || 'unknown'
}

/** À appeler dans le preload() de la scène, avant de créer l'ItemRenderer. */
export function preloadItemTexture(scene: Phaser.Scene, textureKey = ITEM_TEXTURE_KEY): void {
  if (!scene.textures.exists(textureKey)) {
    scene.load.spritesheet(textureKey, ITEM_ASSET_PATH, {
      frameWidth: ITEM_FRAME_SIZE,
      frameHeight: ITEM_FRAME_SIZE,
    })
  }
}

/**
 * Affiche les bonus posés au sol (`GameState.items`) : un jeton par bonus, qui
 * apparaît avec un petit « pop », flotte légèrement, brille de temps en temps,
 * clignote avant d'expirer et laisse un bref éclat sur sa case en disparaissant
 * (ramassé ou expiré : le rendu ne les distingue pas).
 *
 * Le renderer ne décide d'aucune règle : ni l'apparition, ni le ramassage, ni les
 * effets. Les effets visuels sur le personnage relèvent du rendu des joueurs.
 * render() doit être appelé à chaque frame, par exemple depuis la scène de jeu :
 *
 *   preload() : preloadItemTexture(this)
 *   create()  : this.itemRenderer = new ItemRenderer(this)
 *   update()  : this.itemRenderer.render(gameState)
 *   à l'arrêt : this.itemRenderer.destroy()
 */
export class ItemRenderer {
  private readonly items = new Map<string, RenderedItem>()
  private vanishes: Vanish[] = []
  private readonly observedDespawnDurations = new ObservedDespawnDurations()
  private readonly textureKey: string
  private readonly tileSize: number
  private readonly depth: number
  private readonly despawnDuration?: number

  constructor(
    private readonly scene: Phaser.Scene,
    options: ItemRendererOptions = {},
  ) {
    this.textureKey = options.textureKey ?? ITEM_TEXTURE_KEY
    this.tileSize = options.tileSize ?? DEFAULT_TILE_SIZE
    this.depth = options.depth ?? DEFAULT_DEPTH
    this.despawnDuration = options.despawnDuration

    usePixelArtFiltering(scene, this.textureKey)
  }

  render(state: ItemRenderState): void {
    const now = this.scene.time.now
    const visibleItemIds = new Set<string>()

    for (const item of state.items ?? []) {
      visibleItemIds.add(item.id)
      const renderedItem = this.items.get(item.id) ?? this.createItem(item, now)
      this.updateItem(renderedItem, item, now)
    }

    this.removeMissingItems(visibleItemIds, now)
    this.updateVanishes(now)
  }

  destroy(): void {
    for (const renderedItem of this.items.values()) {
      renderedItem.sprite.destroy()
    }
    for (const vanish of this.vanishes) {
      vanish.sprite.destroy()
    }

    this.items.clear()
    this.vanishes = []
    this.observedDespawnDurations.clear()
  }

  private createItem(item: RenderableItem, now: number): RenderedItem {
    const row = ITEM_ICON_ROWS[itemIcon(item)]
    const sprite = this.scene.add.sprite(
      gridToWorld(item.position.x, this.tileSize),
      gridToWorld(item.position.y, this.tileSize),
      this.textureKey,
      row * SHEET_COLUMNS,
    )

    sprite.setDepth(this.depth)
    sprite.setDisplaySize(this.tileSize, this.tileSize)

    const renderedItem: RenderedItem = {
      sprite,
      row,
      baseScaleX: sprite.scaleX,
      baseScaleY: sprite.scaleY,
      appearedAt: now,
      phaseOffsetMs: ((item.position.x * 7 + item.position.y * 13) % 11) * (SHINE_PERIOD_MS / 11),
      lastRenderedAt: now,
      blinkPhase: 0,
      centerX: sprite.x,
      centerY: sprite.y,
    }
    this.items.set(item.id, renderedItem)
    return renderedItem
  }

  private updateItem(renderedItem: RenderedItem, item: RenderableItem, now: number): void {
    const { sprite } = renderedItem
    const localTime = now + renderedItem.phaseOffsetMs

    // Flottement d'un pixel de la planche vers le haut ou le bas, pour rester net.
    renderedItem.centerX = gridToWorld(item.position.x, this.tileSize)
    renderedItem.centerY = gridToWorld(item.position.y, this.tileSize)
    const artPixel = this.tileSize / ITEM_FRAME_SIZE
    const bob = Math.round(Math.sin((2 * Math.PI * localTime) / BOB_PERIOD_MS)) * artPixel
    sprite.setPosition(renderedItem.centerX, renderedItem.centerY + bob)

    // Reflet : quelques frames au début de chaque période, la frame au repos ensuite.
    const shineStep = Math.floor((localTime % SHINE_PERIOD_MS) / SHINE_STEP_MS)
    const column = shineStep < SHINE_COLUMNS.length ? SHINE_COLUMNS[shineStep] : 0
    sprite.setFrame(renderedItem.row * SHEET_COLUMNS + column)

    const scale = appearScale(now - renderedItem.appearedAt)
    sprite.setScale(renderedItem.baseScaleX * scale, renderedItem.baseScaleY * scale)

    this.advanceBlink(renderedItem, item, now - renderedItem.lastRenderedAt)
    renderedItem.lastRenderedAt = now
    sprite.setAlpha(renderedItem.blinkPhase >= 0.5 ? BLINK_ALPHA : 1)
  }

  /**
   * Fait clignoter un bonus qui approche de sa disparition, de plus en plus vite.
   * Sans `despawnTimer`, le bonus reste au sol jusqu'au ramassage : pas de clignotement.
   */
  private advanceBlink(renderedItem: RenderedItem, item: RenderableItem, elapsedMs: number): void {
    const lifeProgress = this.lifeProgress(item)
    if (lifeProgress === undefined || lifeProgress < BLINK_FROM_PROGRESS) {
      renderedItem.blinkPhase = 0
      return
    }

    const blinkProgress = (lifeProgress - BLINK_FROM_PROGRESS) / (1 - BLINK_FROM_PROGRESS)
    const blinkPeriodMs = interpolate(BLINK_PERIOD_MS.start, BLINK_PERIOD_MS.end, blinkProgress)
    renderedItem.blinkPhase = (renderedItem.blinkPhase + elapsedMs / blinkPeriodMs) % 1
  }

  /** Part de la durée de vie écoulée, de 0 à 1, ou undefined si le bonus n'expire pas. */
  private lifeProgress(item: RenderableItem): number | undefined {
    if (item.despawnTimer === undefined) {
      return undefined
    }

    const duration =
      this.despawnDuration ?? this.observedDespawnDurations.observe(item.id, item.despawnTimer)
    return duration > 0 ? clamp01(1 - item.despawnTimer / duration) : 1
  }

  private removeMissingItems(visibleItemIds: ReadonlySet<string>, now: number): void {
    for (const [itemId, renderedItem] of this.items) {
      if (visibleItemIds.has(itemId)) {
        continue
      }

      this.startVanish(renderedItem, now)
      renderedItem.sprite.destroy()
      this.items.delete(itemId)
      this.observedDespawnDurations.forget(itemId)
    }
  }

  private startVanish(renderedItem: RenderedItem, now: number): void {
    const sprite = this.scene.add.sprite(
      renderedItem.centerX,
      renderedItem.centerY,
      this.textureKey,
      VANISH_ROW * SHEET_COLUMNS,
    )

    sprite.setDepth(this.depth)
    sprite.setDisplaySize(this.tileSize, this.tileSize)
    this.vanishes.push({ sprite, startedAt: now })
  }

  /** Fait avancer les éclats de disparition et détruit ceux qui sont terminés. */
  private updateVanishes(now: number): void {
    this.vanishes = this.vanishes.filter((vanish) => {
      const step = Math.floor((now - vanish.startedAt) / VANISH_STEP_MS)
      if (step >= VANISH_STEPS) {
        vanish.sprite.destroy()
        return false
      }

      vanish.sprite.setFrame(VANISH_ROW * SHEET_COLUMNS + step)
      return true
    })
  }
}

/** « Pop » d'apparition : le jeton grandit un peu au-delà de sa taille, puis s'y pose. */
function appearScale(elapsedMs: number): number {
  const progress = elapsedMs / APPEAR_DURATION_MS
  if (progress >= 1) {
    return 1
  }
  if (progress < 0.6) {
    return 0.3 + (1.15 - 0.3) * (progress / 0.6)
  }
  return 1.15 - 0.15 * ((progress - 0.6) / 0.4)
}
