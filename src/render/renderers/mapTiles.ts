import type Phaser from 'phaser'
import { TileType, type GameMap } from '../../../types/Map'
import type { Position } from '../../../types/Position'

export const MAP_TILES_TEXTURE_KEY = 'map-tiles'
export const MAP_TILES_ASSET_PATH = '/assets/tiles.png'
export const MAP_TILE_FRAME_SIZE = 32

/**
 * Disposition de public/assets/tiles.png (voir src/render/sprites/tiles.mjs), en
 * index de frame (ligne × 5 + colonne). Toutes les cases sont opaques, sauf les
 * étapes de bris de la caisse, à afficher par-dessus le sol qui la remplace.
 */
export const MAP_TILE_FRAMES = {
  /** Sol en herbe, 4 variantes. */
  floor: [0, 1, 2, 3],
  /** Sol assombri par l'ombre d'un mur ou d'une caisse posé sur la case du dessus. */
  floorShadowed: 4,
  /** Mur indestructible en pierre bleue, 3 variantes. */
  wall: [5, 6, 7],
  /** Caisse destructible posée sur l'herbe. */
  crate: 10,
  /** Bris de la caisse en 4 étapes, sur fond transparent. */
  crateBreaking: [11, 12, 13, 14],
  /** Point d'apparition, 2 frames à alterner pour le faire luire. */
  spawn: [15, 16],
} as const

/** À appeler dans le preload() de la scène qui affiche la carte. */
export function preloadMapTiles(scene: Phaser.Scene, textureKey = MAP_TILES_TEXTURE_KEY): void {
  if (!scene.textures.exists(textureKey)) {
    scene.load.spritesheet(textureKey, MAP_TILES_ASSET_PATH, {
      frameWidth: MAP_TILE_FRAME_SIZE,
      frameHeight: MAP_TILE_FRAME_SIZE,
    })
  }
}

/**
 * Frame de la planche à afficher pour la case `position` de la carte.
 *
 * Purement visuel : la variante du sol ou du mur dépend de la position, pour
 * qu'une case garde toujours la même apparence et que la carte ne paraisse pas
 * répétitive ; le sol est assombri sous un mur ou une caisse. Le point
 * d'apparition renvoie sa première frame : `MAP_TILE_FRAMES.spawn` donne les deux.
 */
export function mapTileFrame(map: Readonly<Pick<GameMap, 'tiles'>>, position: Position): number {
  const { x, y } = position
  switch (map.tiles[y]?.[x]) {
    case TileType.WALL:
      return MAP_TILE_FRAMES.wall[variant(x, y, MAP_TILE_FRAMES.wall.length)]
    case TileType.WALL_DESTRUCTIBLE:
      return MAP_TILE_FRAMES.crate
    case TileType.SPAWN:
      return MAP_TILE_FRAMES.spawn[0]
    default: {
      const above = map.tiles[y - 1]?.[x]
      if (above === TileType.WALL || above === TileType.WALL_DESTRUCTIBLE) {
        return MAP_TILE_FRAMES.floorShadowed
      }
      return MAP_TILE_FRAMES.floor[variant(x, y, MAP_TILE_FRAMES.floor.length)]
    }
  }
}

/** Variante stable d'une case, entre 0 et `count` - 1. */
function variant(x: number, y: number, count: number): number {
  return (((x * 7 + y * 13) % count) + count) % count
}
