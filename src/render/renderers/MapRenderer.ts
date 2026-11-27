import type Phaser from 'phaser'
import type { GameState } from '../../../types/GameState'
import type { Position } from '../../../types/Position'
import { MAP_TILES_TEXTURE_KEY, mapTileFrame } from './mapTiles'
import { usePixelArtFiltering } from './pixelArt'

export interface MapRendererOptions {
  readonly tileSize?: number
  readonly depth?: number
  /** Planche des cases, chargée par preloadMapTiles(). */
  readonly textureKey?: string
}

interface RenderedTile {
  readonly image: Phaser.GameObjects.Image
  frame: number
}

/**
 * Affiche chaque case de GameState.map avec sa frame de la planche tiles.png,
 * choisie par mapTileFrame() : herbe, mur en pierre, caisse ou point d'apparition.
 */
export class MapRenderer {
  private readonly renderedTiles = new Map<string, RenderedTile>()
  private readonly tileSize: number
  private readonly depth: number
  private readonly textureKey: string

  constructor(
    private readonly scene: Phaser.Scene,
    options: MapRendererOptions = {},
  ) {
    this.tileSize = options.tileSize ?? 64
    this.depth = options.depth ?? 0
    this.textureKey = options.textureKey ?? MAP_TILES_TEXTURE_KEY
  }

  render(state: GameState): void {
    const { map } = state
    const visibleTileKeys = new Set<string>()

    for (let y = 0; y < map.height; y += 1) {
      for (let x = 0; x < map.width; x += 1) {
        if (map.tiles[y]?.[x] === undefined) {
          continue
        }

        const position = { x, y }
        const key = this.tileKey(position)
        // Recalculée pour chaque case : l'ombre du sol dépend de la case du
        // dessus, qui peut changer sans que la case elle-même change.
        const frame = mapTileFrame(map, position)
        const renderedTile = this.renderedTiles.get(key)

        visibleTileKeys.add(key)

        if (!renderedTile) {
          this.createTile(key, position, frame)
        } else if (renderedTile.frame !== frame) {
          renderedTile.image.setFrame(frame)
          renderedTile.frame = frame
        }
      }
    }

    this.removeMissingTiles(visibleTileKeys)
  }

  destroy(): void {
    for (const renderedTile of this.renderedTiles.values()) {
      renderedTile.image.destroy()
    }

    this.renderedTiles.clear()
  }

  private createTile(key: string, position: Position, frame: number): void {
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

    this.renderedTiles.set(key, { image, frame })
  }

  private removeMissingTiles(visibleTileKeys: ReadonlySet<string>): void {
    for (const [key, renderedTile] of this.renderedTiles) {
      if (visibleTileKeys.has(key)) {
        continue
      }

      renderedTile.image.destroy()
      this.renderedTiles.delete(key)
    }
  }

  private tileKey(position: Position): string {
    return `${position.x},${position.y}`
  }

  private gridToWorld(coordinate: number): number {
    return (coordinate + 0.5) * this.tileSize
  }
}
