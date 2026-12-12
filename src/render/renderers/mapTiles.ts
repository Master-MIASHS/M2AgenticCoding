import type Phaser from 'phaser'
import { TileType, type GameMap } from '../../../types/Map'
import type { Position } from '../../../types/Position'
import { assetPath } from '../assetPath'

export const MAP_TILES_TEXTURE_KEY = 'map-tiles'
export const MAP_TILES_ASSET_PATH = assetPath('tiles.png')
export const MAP_TILE_FRAME_SIZE = 32

/**
 * Disposition de public/assets/tiles.png (voir src/render/sprites/tiles.mjs), en
 * index de frame (ligne × 9 + colonne). Toutes les cases sont opaques, sauf les
 * étapes de bris de la caisse, à afficher par-dessus le sol qui la remplace.
 */
export const MAP_TILE_FRAMES = {
  /** Sol en herbe, 4 variantes. */
  floor: [0, 1, 2, 3],
  /** Sol assombri par l'ombre d'un mur ou d'une caisse posé sur la case du dessus. */
  floorShadowed: 4,
  /**
   * Mur indestructible en pierre bleue dont on voit la face avant (pas de mur
   * juste en dessous) : première frame de chacune des 3 variantes. La frame
   * exacte ajoute 4 s'il y a un mur au-dessus, 2 à gauche et 1 à droite.
   */
  wallFront: [9, 18, 27],
  /**
   * Dessus d'un mur qui continue juste en dessous : première frame sans mur
   * au-dessus, puis avec. La frame exacte ajoute 3 × bord gauche + bord droit,
   * chaque bord valant une valeur de WALL_SIDE.
   */
  wallTop: [36, 45],
  /** Caisse destructible posée sur l'herbe. */
  crate: 54,
  /** Bris de la caisse en 4 étapes, sur fond transparent. */
  crateBreaking: [55, 56, 57, 58],
  /** Point d'apparition, 2 frames à alterner pour le faire luire. */
  spawn: [63, 64],
} as const

/** Durée d'affichage de chaque frame de la lueur du point d'apparition (2 changements par seconde). */
export const SPAWN_GLOW_FRAME_MS = 500

/** Durée d'affichage de chaque étape du bris de la caisse : 4 étapes, environ 300 ms. */
export const CRATE_BREAKING_STEP_MS = 75

/**
 * Frame de la lueur du point d'apparition au temps de scène `timeMs` : les deux
 * frames de MAP_TILE_FRAMES.spawn alternent toutes les SPAWN_GLOW_FRAME_MS.
 * Fonction pure du temps, pour que tous les points d'apparition luisent ensemble.
 */
export function spawnGlowFrame(timeMs: number): number {
  const { spawn } = MAP_TILE_FRAMES
  if (!Number.isFinite(timeMs) || timeMs < 0) return spawn[0]
  return spawn[Math.floor(timeMs / SPAWN_GLOW_FRAME_MS) % spawn.length]
}

/** Ce qui borde un dessus de mur, à gauche ou à droite. */
export const WALL_SIDE = {
  /** Pas de mur : le bord du dessus est tracé. */
  open: 0,
  /** Mur dont on voit la face avant : bord tracé sous son dessus. */
  front: 1,
  /** Dessus d'un autre mur : les deux dessus se rejoignent, sans bord. */
  top: 2,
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
 * répétitive ; le sol est assombri sous un mur ou une caisse. Les murs voisins
 * se raccordent : un mur posé sur un autre ne montre que son dessus, et les bords
 * ne sont tracés que là où le mur s'arrête. Le point d'apparition luit : sa
 * frame dépend du temps de scène `timeMs` (voir spawnGlowFrame), 0 par défaut.
 */
export function mapTileFrame(
  map: Readonly<Pick<GameMap, 'tiles'>>,
  position: Position,
  timeMs = 0,
): number {
  const { x, y } = position
  const isWall = (dx: number, dy: number) => map.tiles[y + dy]?.[x + dx] === TileType.WALL
  switch (map.tiles[y]?.[x]) {
    case TileType.WALL: {
      if (isWall(0, 1)) {
        const first = MAP_TILE_FRAMES.wallTop[isWall(0, -1) ? 1 : 0]
        return first + 3 * wallSide(map, x - 1, y) + wallSide(map, x + 1, y)
      }
      const first = MAP_TILE_FRAMES.wallFront[variant(x, y, MAP_TILE_FRAMES.wallFront.length)]
      return first + (isWall(0, -1) ? 4 : 0) + (isWall(-1, 0) ? 2 : 0) + (isWall(1, 0) ? 1 : 0)
    }
    case TileType.WALL_DESTRUCTIBLE:
      return MAP_TILE_FRAMES.crate
    case TileType.SPAWN:
      return spawnGlowFrame(timeMs)
    default: {
      const above = map.tiles[y - 1]?.[x]
      if (above === TileType.WALL || above === TileType.WALL_DESTRUCTIBLE) {
        return MAP_TILE_FRAMES.floorShadowed
      }
      return MAP_TILE_FRAMES.floor[variant(x, y, MAP_TILE_FRAMES.floor.length)]
    }
  }
}

/** Ce qui borde un dessus de mur sur la case (x, y) : voir WALL_SIDE. */
function wallSide(map: Readonly<Pick<GameMap, 'tiles'>>, x: number, y: number): number {
  if (map.tiles[y]?.[x] !== TileType.WALL) return WALL_SIDE.open
  return map.tiles[y + 1]?.[x] === TileType.WALL ? WALL_SIDE.top : WALL_SIDE.front
}

/** Variante stable d'une case, entre 0 et `count` - 1. */
function variant(x: number, y: number, count: number): number {
  return (((x * 7 + y * 13) % count) + count) % count
}
