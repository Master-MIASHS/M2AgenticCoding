import type Phaser from 'phaser'
import type { GameState } from '../../../types/GameState'
import { TileType, type Tile } from '../../../types/Map'
import type { Position } from '../../../types/Position'
import {
  CRATE_BREAKING_STEP_MS,
  MAP_TILE_FRAMES,
  MAP_TILES_TEXTURE_KEY,
  mapTileFrame,
} from './mapTiles'
import { usePixelArtFiltering } from './pixelArt'
import { sceneNow, type RenderNow } from './renderClock'

export interface MapRendererOptions {
  /**
   * Temps de rendu, en ms. Par défaut `scene.time.now` ; GameScene y branche une
   * horloge qui exclut la pause (voir renderClock.ts).
   */
  readonly now?: RenderNow
  readonly tileSize?: number
  readonly depth?: number
  /** Planche des cases, chargée par preloadMapTiles(). */
  readonly textureKey?: string
}

interface RenderedTile {
  readonly image: Phaser.GameObjects.Image
  frame: number
  /** Dernière valeur de la case, pour repérer une caisse devenue sol. */
  tile: Tile
}

/** Bris d'une caisse, joué par-dessus le sol qui la remplace. */
interface CrateBreaking {
  readonly image: Phaser.GameObjects.Image
  readonly startedAt: number
}

/**
 * Affiche chaque case de GameState.map avec sa frame de la planche tiles.png,
 * choisie par mapTileFrame() : herbe, mur en pierre, caisse ou point d'apparition
 * (qui luit avec le temps de scène). Quand une caisse devient sol entre deux
 * états, son bris est joué par-dessus la case : c'est un constat de l'état,
 * jamais une décision de destruction. render() est à appeler à chaque frame.
 */
export class MapRenderer {
  private readonly now: RenderNow
  private readonly renderedTiles = new Map<string, RenderedTile>()
  private readonly crateBreakings = new Map<string, CrateBreaking>()
  private readonly tileSize: number
  private readonly depth: number
  private readonly textureKey: string

  constructor(
    private readonly scene: Phaser.Scene,
    options: MapRendererOptions = {},
  ) {
    this.now = options.now ?? sceneNow(scene)
    this.tileSize = options.tileSize ?? 64
    this.depth = options.depth ?? 0
    this.textureKey = options.textureKey ?? MAP_TILES_TEXTURE_KEY
  }

  render(state: GameState): void {
    const { map } = state
    const now = this.now()
    const visibleTileKeys = new Set<string>()

    for (let y = 0; y < map.height; y += 1) {
      for (let x = 0; x < map.width; x += 1) {
        if (map.tiles[y]?.[x] === undefined) {
          continue
        }

        const position = { x, y }
        const key = this.tileKey(position)
        const tile = map.tiles[y][x]
        // Recalculée pour chaque case : l'ombre du sol dépend de la case du
        // dessus, qui peut changer sans que la case elle-même change, et la
        // lueur d'un point d'apparition dépend du temps.
        const frame = mapTileFrame(map, position, now)
        const renderedTile = this.renderedTiles.get(key)

        visibleTileKeys.add(key)

        if (!renderedTile) {
          this.createTile(key, position, frame, tile)
          continue
        }
        if (renderedTile.tile === TileType.WALL_DESTRUCTIBLE && tile === TileType.FLOOR) {
          this.startCrateBreaking(key, position, now)
        }
        renderedTile.tile = tile
        if (renderedTile.frame !== frame) {
          renderedTile.image.setFrame(frame)
          renderedTile.frame = frame
        }
      }
    }

    this.removeMissingTiles(visibleTileKeys)
    this.updateCrateBreakings(now)
  }

  destroy(): void {
    for (const renderedTile of this.renderedTiles.values()) {
      renderedTile.image.destroy()
    }
    for (const breaking of this.crateBreakings.values()) {
      breaking.image.destroy()
    }

    this.renderedTiles.clear()
    this.crateBreakings.clear()
  }

  private createTile(key: string, position: Position, frame: number, tile: Tile): void {
    if (this.renderedTiles.size === 0) {
      // La planche reste nette une fois agrandie de 32 à 64 px. Réglé au premier
      // dessin plutôt que dans le constructeur, pour que créer le renderer ne
      // demande rien à la scène (les doublures de scène des tests de GameScene
      // n'ont pas de cache de textures).
      usePixelArtFiltering(this.scene, this.textureKey)
    }

    const image = this.scene.add.image(
      this.gridToWorld(position.x),
      this.gridToWorld(position.y),
      this.textureKey,
      frame,
    )

    image.setDisplaySize(this.tileSize, this.tileSize)
    image.setDepth(this.depth)

    this.renderedTiles.set(key, { image, frame, tile })
  }

  /** Lance le bris d'une caisse sur la case, par-dessus le sol (et sous les bonus). */
  private startCrateBreaking(key: string, position: Position, now: number): void {
    this.crateBreakings.get(key)?.image.destroy()
    const image = this.scene.add.image(
      this.gridToWorld(position.x),
      this.gridToWorld(position.y),
      this.textureKey,
      MAP_TILE_FRAMES.crateBreaking[0],
    )
    image.setDisplaySize(this.tileSize, this.tileSize)
    image.setDepth(this.depth + 1)
    this.crateBreakings.set(key, { image, startedAt: now })
  }

  /** Fait avancer les bris de caisse et retire ceux qui sont terminés. */
  private updateCrateBreakings(now: number): void {
    const frames = MAP_TILE_FRAMES.crateBreaking
    for (const [key, breaking] of this.crateBreakings) {
      const step = Math.floor((now - breaking.startedAt) / CRATE_BREAKING_STEP_MS)
      if (step >= frames.length) {
        breaking.image.destroy()
        this.crateBreakings.delete(key)
        continue
      }
      breaking.image.setFrame(frames[Math.max(0, step)])
    }
  }

  private removeMissingTiles(visibleTileKeys: ReadonlySet<string>): void {
    for (const [key, renderedTile] of this.renderedTiles) {
      if (visibleTileKeys.has(key)) {
        continue
      }

      renderedTile.image.destroy()
      this.renderedTiles.delete(key)
      this.crateBreakings.get(key)?.image.destroy()
      this.crateBreakings.delete(key)
    }
  }

  private tileKey(position: Position): string {
    return `${position.x},${position.y}`
  }

  private gridToWorld(coordinate: number): number {
    return (coordinate + 0.5) * this.tileSize
  }
}
