import type Phaser from 'phaser'
import type { RemovedItem } from '../../../types/GameState'
import type { Item } from '../../../types/Item'
import { ITEM_DESPAWN_TICKS } from '../../objects/config'
import { assetPath } from '../assetPath'
import { clamp01, interpolate } from './animationMath'
import { DEFAULT_TILE_SIZE, gridToWorld } from './gridPosition'
import { usePixelArtFiltering } from './pixelArt'
import { sceneNow, type RenderNow } from './renderClock'

export const ITEM_TEXTURE_KEY = 'items'
export const ITEM_ASSET_PATH = assetPath('items.png')
export const ITEM_FRAME_SIZE = 32

/**
 * Disposition de public/assets/items.png (voir src/render/sprites/items.mjs) :
 * une ligne par icône ; colonne 0 au repos, colonnes 1 à 3 pour le reflet ;
 * dernière ligne pour l'éclat de disparition.
 */
const SHEET_COLUMNS = 4
const SHINE_COLUMNS = [1, 2, 3]
const VANISH_ROW = 8
const VANISH_STEPS = 4
export const ITEM_ICON_ROWS = {
  heart: 0,
  bombCapacity: 1,
  bombRange: 2,
  speed: 3,
  shield: 4,
  kick: 5,
  wallPass: 6,
  unknown: 7,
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
const ICON_BY_ABILITY = new Map<string, ItemIcon>([
  ['canKickBombs', 'kick'],
  ['canPassDestructible', 'wallPass'],
])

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

/**
 * Durée, en ms, de l'effet joué selon la raison du retrait (`GameState.removedItems`) :
 * ramassé (saut vers le haut), brûlé (se consume), expiré (clignote puis s'efface).
 */
export const ITEM_DEPARTURE_MS = { picked: 260, burned: 420, expired: 440 } as const

type DepartureReason = keyof typeof ITEM_DEPARTURE_MS

/** Hauteur du saut d'un bonus ramassé, et grossissement atteint, en fraction de case. */
const PICKUP_RISE = 0.6
const PICKUP_GROW = 0.35

/** Teinte d'un bonus brûlé à la fin de l'effet : charbon. */
const CHARRED_TINT = { r: 0x2a, g: 0x1c, b: 0x14 }

/** Bonus expiré : demi-période du clignotement, puis fondu final, en ms. */
const EXPIRE_BLINK_STEP_MS = 55
const EXPIRE_FADE_MS = 160

/** Sous les bombes, les explosions et les joueurs. */
const DEFAULT_DEPTH = 4

/** Champs de types/Item.ts lus par le rendu, en lecture seule. */
export type RenderableItem = Readonly<
  Pick<Item, 'id' | 'position' | 'itemType' | 'effect' | 'despawnTimer'>
>

/**
 * Partie de l'état lue par l'ItemRenderer. `items` est optionnel, comme dans le
 * GameState : un état sans bonus convient aussi. L'intersection avec `object` évite
 * que TypeScript refuse un objet qui n'aurait aucun autre champ en commun.
 */
export type ItemRenderState = object & {
  readonly items?: readonly RenderableItem[]
  /** Raison du retrait de chaque bonus disparu à la dernière étape. */
  readonly removedItems?: readonly Readonly<Pick<RemovedItem, 'id' | 'reason'>>[]
}

export interface ItemRendererOptions {
  /**
   * Temps de rendu, en ms. Par défaut `scene.time.now` ; GameScene y branche une
   * horloge qui exclut la pause (voir renderClock.ts).
   */
  readonly now?: RenderNow
  readonly textureKey?: string
  readonly tileSize?: number
  readonly depth?: number
  /**
   * Durée de vie d'un bonus, dans l'unité de `despawnTimer`. Par défaut, celle de
   * la configuration centrale (`ITEM_DESPAWN_TICKS`) ; sans durée connue, un bonus
   * ne clignote pas.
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

/** Jeton d'un bonus retiré pour une raison connue, animé selon cette raison avant d'être détruit. */
interface Departure {
  readonly sprite: Phaser.GameObjects.Sprite
  readonly reason: DepartureReason
  readonly startedAt: number
  readonly centerX: number
  readonly centerY: number
  readonly baseScaleX: number
  readonly baseScaleY: number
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

  const { stat, value } = item.effect
  if (stat === 'ability') {
    return ICON_BY_ABILITY.get(String(value)) ?? 'unknown'
  }

  return ICON_BY_STAT.get(stat) ?? 'unknown'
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
 * clignote avant d'expirer et, en disparaissant, joue l'effet de la raison lue
 * dans `GameState.removedItems` : ramassé, il saute vers le haut ; brûlé, il
 * noircit et se consume ; expiré, il clignote puis s'efface. Sans raison connue,
 * un bref éclat est joué sur sa case.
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
  private readonly now: RenderNow
  private readonly items = new Map<string, RenderedItem>()
  private vanishes: Vanish[] = []
  private departures: Departure[] = []
  private readonly textureKey: string
  private readonly tileSize: number
  private readonly depth: number
  private readonly despawnDuration?: number

  constructor(
    private readonly scene: Phaser.Scene,
    options: ItemRendererOptions = {},
  ) {
    this.now = options.now ?? sceneNow(scene)
    this.textureKey = options.textureKey ?? ITEM_TEXTURE_KEY
    this.tileSize = options.tileSize ?? DEFAULT_TILE_SIZE
    this.depth = options.depth ?? DEFAULT_DEPTH
    this.despawnDuration = options.despawnDuration ?? ITEM_DESPAWN_TICKS

    usePixelArtFiltering(scene, this.textureKey)
  }

  render(state: ItemRenderState): void {
    const now = this.now()
    const visibleItemIds = new Set<string>()

    for (const item of state.items ?? []) {
      visibleItemIds.add(item.id)
      const renderedItem = this.items.get(item.id) ?? this.createItem(item, now)
      this.updateItem(renderedItem, item, now)
    }

    this.removeMissingItems(visibleItemIds, now, state.removedItems ?? [])
    this.updateVanishes(now)
    this.updateDepartures(now)
  }

  destroy(): void {
    for (const renderedItem of this.items.values()) {
      renderedItem.sprite.destroy()
    }
    for (const vanish of this.vanishes) {
      vanish.sprite.destroy()
    }
    for (const departure of this.departures) {
      departure.sprite.destroy()
    }

    this.items.clear()
    this.vanishes = []
    this.departures = []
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

  /**
   * Part de la durée de vie écoulée, de 0 à 1, ou undefined si le bonus n'expire
   * pas ou si sa durée de vie est inconnue.
   */
  private lifeProgress(item: RenderableItem): number | undefined {
    if (item.despawnTimer === undefined || this.despawnDuration === undefined) {
      return undefined
    }

    return this.despawnDuration > 0 ? clamp01(1 - item.despawnTimer / this.despawnDuration) : 1
  }

  private removeMissingItems(
    visibleItemIds: ReadonlySet<string>,
    now: number,
    removedItems: NonNullable<ItemRenderState['removedItems']>,
  ): void {
    const reasons = new Map(removedItems.map((removed) => [removed.id, removed.reason]))
    for (const [itemId, renderedItem] of this.items) {
      if (visibleItemIds.has(itemId)) {
        continue
      }

      const reason = reasons.get(itemId)
      if (reason !== undefined && Object.hasOwn(ITEM_DEPARTURE_MS, reason)) {
        this.startDeparture(renderedItem, reason, now)
      } else {
        this.startVanish(renderedItem, now)
        renderedItem.sprite.destroy()
      }
      this.items.delete(itemId)
    }
  }

  /** Garde le jeton d'un bonus retiré pour l'animer selon la raison du retrait. */
  private startDeparture(renderedItem: RenderedItem, reason: DepartureReason, now: number): void {
    const { sprite } = renderedItem
    sprite.setFrame(renderedItem.row * SHEET_COLUMNS)
    this.departures.push({
      sprite,
      reason,
      startedAt: now,
      centerX: renderedItem.centerX,
      centerY: renderedItem.centerY,
      baseScaleX: renderedItem.baseScaleX,
      baseScaleY: renderedItem.baseScaleY,
    })
  }

  /** Fait avancer les effets de retrait et détruit les jetons dont l'effet est terminé. */
  private updateDepartures(now: number): void {
    this.departures = this.departures.filter((departure) => {
      const elapsedMs = Math.max(0, now - departure.startedAt)
      if (elapsedMs >= ITEM_DEPARTURE_MS[departure.reason]) {
        departure.sprite.destroy()
        return false
      }

      const progress = elapsedMs / ITEM_DEPARTURE_MS[departure.reason]
      switch (departure.reason) {
        case 'picked':
          this.animatePickup(departure, progress)
          break
        case 'burned':
          this.animateBurn(departure, progress)
          break
        case 'expired':
          this.animateExpire(departure, elapsedMs)
          break
      }
      return true
    })
  }

  /** Ramassé : petit saut vers le haut, le jeton grossit et s'efface. */
  private animatePickup(departure: Departure, progress: number): void {
    const { sprite } = departure
    const rise = (1 - (1 - progress) ** 2) * PICKUP_RISE * this.tileSize
    const grow = 1 + PICKUP_GROW * progress
    sprite.setPosition(departure.centerX, departure.centerY - rise)
    sprite.setScale(departure.baseScaleX * grow, departure.baseScaleY * grow)
    sprite.setAlpha(1 - progress)
  }

  /** Brûlé : le jeton noircit et se consume de haut en bas, posé sur sa case. */
  private animateBurn(departure: Departure, progress: number): void {
    const { sprite } = departure
    const channel = (to: number) => Math.round(interpolate(0xff, to, Math.min(1, progress * 1.6)))
    sprite.setTint((channel(CHARRED_TINT.r) << 16) | (channel(CHARRED_TINT.g) << 8) | channel(CHARRED_TINT.b))
    const height = 1 - 0.8 * progress
    sprite.setScale(departure.baseScaleX, departure.baseScaleY * height)
    sprite.setPosition(departure.centerX, departure.centerY + ((1 - height) * this.tileSize) / 2)
    sprite.setAlpha(1 - progress ** 2)
  }

  /** Expiré : clignote, puis s'efface sur place. */
  private animateExpire(departure: Departure, elapsedMs: number): void {
    const { sprite } = departure
    sprite.setPosition(departure.centerX, departure.centerY)
    const fadeFromMs = ITEM_DEPARTURE_MS.expired - EXPIRE_FADE_MS
    if (elapsedMs < fadeFromMs) {
      const off = Math.floor(elapsedMs / EXPIRE_BLINK_STEP_MS) % 2 === 1
      sprite.setAlpha(off ? BLINK_ALPHA / 2 : 1)
      return
    }
    sprite.setAlpha(1 - (elapsedMs - fadeFromMs) / EXPIRE_FADE_MS)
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
