import type Phaser from 'phaser'
import type { Position } from '../../../types/Position'
import { DEFAULT_TILE_SIZE, gridToWorld } from './gridPosition'
import { usePixelArtFiltering } from './pixelArt'

export const ITEM_TEXTURE_KEY = 'items'
export const ITEM_ASSET_PATH = '/assets/items.png'
export const ITEM_FRAME_SIZE = 32

/**
 * Disposition de public/assets/items.png (voir src/render/sprites/items.mjs) :
 * une ligne par icône ; colonne 0 au repos, colonnes 1 à 3 pour le reflet.
 */
const SHEET_COLUMNS = 4
const SHINE_COLUMNS = [1, 2, 3]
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

/** Partie de l'état lue par l'ItemRenderer : un GameState sans bonus convient aussi. */
export interface ItemRenderState {
  readonly items?: readonly RenderableItem[]
}

export interface ItemRendererOptions {
  readonly textureKey?: string
  readonly tileSize?: number
  readonly depth?: number
}

interface RenderedItem {
  readonly sprite: Phaser.GameObjects.Sprite
  readonly row: number
  readonly baseScaleX: number
  readonly baseScaleY: number
  readonly appearedAt: number
  /** Décalage propre à chaque bonus, pour qu'ils ne flottent ni ne brillent tous ensemble. */
  readonly phaseOffsetMs: number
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
 * apparaît avec un petit « pop », flotte légèrement et brille de temps en temps.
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
  private readonly textureKey: string
  private readonly tileSize: number
  private readonly depth: number

  constructor(
    private readonly scene: Phaser.Scene,
    options: ItemRendererOptions = {},
  ) {
    this.textureKey = options.textureKey ?? ITEM_TEXTURE_KEY
    this.tileSize = options.tileSize ?? DEFAULT_TILE_SIZE
    this.depth = options.depth ?? DEFAULT_DEPTH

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

    this.removeMissingItems(visibleItemIds)
  }

  destroy(): void {
    for (const renderedItem of this.items.values()) {
      renderedItem.sprite.destroy()
    }

    this.items.clear()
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
    }
    this.items.set(item.id, renderedItem)
    return renderedItem
  }

  private updateItem(renderedItem: RenderedItem, item: RenderableItem, now: number): void {
    const { sprite } = renderedItem
    const localTime = now + renderedItem.phaseOffsetMs

    // Flottement d'un pixel de la planche vers le haut ou le bas, pour rester net.
    const artPixel = this.tileSize / ITEM_FRAME_SIZE
    const bob = Math.round(Math.sin((2 * Math.PI * localTime) / BOB_PERIOD_MS)) * artPixel
    sprite.setPosition(
      gridToWorld(item.position.x, this.tileSize),
      gridToWorld(item.position.y, this.tileSize) + bob,
    )

    // Reflet : quelques frames au début de chaque période, la frame au repos ensuite.
    const shineStep = Math.floor((localTime % SHINE_PERIOD_MS) / SHINE_STEP_MS)
    const column = shineStep < SHINE_COLUMNS.length ? SHINE_COLUMNS[shineStep] : 0
    sprite.setFrame(renderedItem.row * SHEET_COLUMNS + column)

    const scale = appearScale(now - renderedItem.appearedAt)
    sprite.setScale(renderedItem.baseScaleX * scale, renderedItem.baseScaleY * scale)
  }

  private removeMissingItems(visibleItemIds: ReadonlySet<string>): void {
    for (const [itemId, renderedItem] of this.items) {
      if (visibleItemIds.has(itemId)) {
        continue
      }

      renderedItem.sprite.destroy()
      this.items.delete(itemId)
    }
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
