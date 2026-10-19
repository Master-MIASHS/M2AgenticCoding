import type Phaser from 'phaser'
import type { GameState } from '../../../types/GameState'
import { TileType, type Tile } from '../../../types/Map'
import type { Position } from '../../../types/Position'

interface TileStyle {
  readonly fillColor: number
  readonly fillAlpha: number
  readonly strokeColor: number
  readonly strokeWidth: number
}

export const MAP_TILE_STYLES: Readonly<Record<TileType, TileStyle>> = {
  [TileType.FLOOR]: {
    fillColor: 0x73a942,
    fillAlpha: 1,
    strokeColor: 0x5b8a35,
    strokeWidth: 1,
  },
  [TileType.WALL]: {
    fillColor: 0x384454,
    fillAlpha: 1,
    strokeColor: 0x202938,
    strokeWidth: 2,
  },
  [TileType.WALL_DESTRUCTIBLE]: {
    fillColor: 0x8c4d22,
    fillAlpha: 1,
    strokeColor: 0x542b14,
    strokeWidth: 2,
  },
  [TileType.SPAWN]: {
    fillColor: 0x669b3b,
    fillAlpha: 1,
    strokeColor: 0x4c7d2c,
    strokeWidth: 1,
  },
}

export interface MapRendererOptions {
  readonly tileSize?: number
  readonly depth?: number
}

interface RenderedTile {
  readonly rectangle: Phaser.GameObjects.Rectangle
  readonly position: Position
  details: Phaser.GameObjects.Rectangle[]
  tile: Tile
}

export class MapRenderer {
  private readonly renderedTiles = new Map<string, RenderedTile>()
  private readonly tileSize: number
  private readonly depth: number

  constructor(
    private readonly scene: Phaser.Scene,
    options: MapRendererOptions = {},
  ) {
    this.tileSize = options.tileSize ?? 64
    this.depth = options.depth ?? 0
  }

  render(state: GameState): void {
    const { map } = state
    const visibleTileKeys = new Set<string>()

    for (let y = 0; y < map.height; y += 1) {
      for (let x = 0; x < map.width; x += 1) {
        const tile = map.tiles[y]?.[x]

        if (tile === undefined) {
          continue
        }

        const position = { x, y }
        const key = this.tileKey(position)
        const renderedTile = this.renderedTiles.get(key)

        visibleTileKeys.add(key)

        if (renderedTile) {
          this.updateTile(renderedTile, tile)
        } else {
          this.createTile(position, tile)
        }
      }
    }

    this.removeMissingTiles(visibleTileKeys)
  }

  destroy(): void {
    for (const renderedTile of this.renderedTiles.values()) {
      this.destroyTile(renderedTile)
    }

    this.renderedTiles.clear()
  }

  private createTile(position: Position, tile: Tile): void {
    const style = MAP_TILE_STYLES[tile]
    const rectangle = this.scene.add.rectangle(
      this.gridToWorld(position.x),
      this.gridToWorld(position.y),
      this.tileSize,
      this.tileSize,
      style.fillColor,
      style.fillAlpha,
    )

    rectangle.setStrokeStyle(style.strokeWidth, style.strokeColor, 1)
    rectangle.setDepth(this.depth)

    this.renderedTiles.set(this.tileKey(position), {
      rectangle,
      position,
      details: this.createTileDetails(position, tile),
      tile,
    })
  }

  private updateTile(renderedTile: RenderedTile, tile: Tile): void {
    if (renderedTile.tile === tile) {
      return
    }

    const style = MAP_TILE_STYLES[tile]

    renderedTile.rectangle.setFillStyle(style.fillColor, style.fillAlpha)
    renderedTile.rectangle.setStrokeStyle(style.strokeWidth, style.strokeColor, 1)
    this.destroyDetails(renderedTile)
    renderedTile.details = this.createTileDetails(renderedTile.position, tile)
    renderedTile.tile = tile
  }

  private removeMissingTiles(visibleTileKeys: ReadonlySet<string>): void {
    for (const [key, renderedTile] of this.renderedTiles) {
      if (visibleTileKeys.has(key)) {
        continue
      }

      this.destroyTile(renderedTile)
      this.renderedTiles.delete(key)
    }
  }

  private createTileDetails(
    position: Position,
    tile: Tile,
  ): Phaser.GameObjects.Rectangle[] {
    const centerX = this.gridToWorld(position.x)
    const centerY = this.gridToWorld(position.y)
    const size = this.tileSize

    switch (tile) {
      case TileType.FLOOR: {
        const variation = (position.x + position.y * 3) % 2
        const leftColor = variation === 0 ? 0x4f7f2d : 0x5c9135
        const rightColor = variation === 0 ? 0x91bd5a : 0x84b34e

        return [
          this.createDetail(
            centerX - size * 0.22,
            centerY - size * 0.16,
            size * 0.18,
            Math.max(2, size * 0.04),
            leftColor,
          ),
          this.createDetail(
            centerX + size * 0.21,
            centerY + size * 0.18,
            Math.max(2, size * 0.04),
            size * 0.16,
            rightColor,
          ),
        ]
      }

      case TileType.WALL:
        return [
          this.createDetail(
            centerX,
            centerY,
            size - 8,
            size - 8,
            0x657181,
          ),
          this.createDetail(
            centerX,
            centerY - size * 0.28,
            size - 12,
            Math.max(3, size * 0.08),
            0x8591a0,
          ),
          this.createDetail(
            centerX,
            centerY + size * 0.06,
            size - 8,
            Math.max(2, size * 0.04),
            0x424c59,
          ),
        ]

      case TileType.WALL_DESTRUCTIBLE:
        return [
          this.createDetail(
            centerX,
            centerY,
            size - 8,
            size - 8,
            0xc97936,
          ),
          this.createDetail(
            centerX,
            centerY,
            size - 8,
            Math.max(5, size * 0.12),
            0x7a3f1e,
          ),
          this.createDetail(
            centerX,
            centerY,
            Math.max(5, size * 0.12),
            size - 8,
            0x7a3f1e,
          ),
          this.createDetail(
            centerX,
            centerY,
            Math.max(4, size * 0.09),
            Math.max(4, size * 0.09),
            0xf0b35f,
          ),
        ]

      case TileType.SPAWN:
        return [
          this.createDetail(
            centerX,
            centerY,
            size * 0.76,
            size * 0.76,
            0x2879a9,
          ),
          this.createDetail(
            centerX,
            centerY,
            size * 0.56,
            size * 0.56,
            0x62b8d9,
          ),
          this.createDetail(
            centerX,
            centerY,
            size * 0.26,
            size * 0.26,
            0xbdebf4,
          ),
        ]
    }
  }

  private createDetail(
    x: number,
    y: number,
    width: number,
    height: number,
    fillColor: number,
  ): Phaser.GameObjects.Rectangle {
    const detail = this.scene.add.rectangle(x, y, width, height, fillColor, 1)

    detail.setDepth(this.depth + 0.1)

    return detail
  }

  private destroyDetails(renderedTile: RenderedTile): void {
    for (const detail of renderedTile.details) {
      detail.destroy()
    }
  }

  private destroyTile(renderedTile: RenderedTile): void {
    renderedTile.rectangle.destroy()
    this.destroyDetails(renderedTile)
  }

  private tileKey(position: Position): string {
    return `${position.x},${position.y}`
  }

  private gridToWorld(coordinate: number): number {
    return (coordinate + 0.5) * this.tileSize
  }
}
