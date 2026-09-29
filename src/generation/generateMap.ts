import type { GameMap } from '../../types/Map';
import { TileType } from '../../types/Map';
import { createEmptyMap, setTile, findSpawnPoints } from './grid';

export interface GenerateMapOptions {
  width: number;
  height: number;
}

/**
 * Construit une carte jouable à partir des outils de grid.ts.
 *
 * Version 1 (statique) : murs indestructibles sur le pourtour, deux murs
 * cassables d'exemple à l'intérieur, et quatre spawns dans les coins
 * intérieurs. La carte est identique à chaque appel.
 *
 * Les algorithmes de génération procédurale (random, dfs, prim, automate
 * cellulaire) viendront remplacer ce placement fixe, pilotés par un
 * paramètre `difficulty`.
 */
export function generateMap({ width, height }: GenerateMapOptions): GameMap {
  const map = createEmptyMap(width, height);

  // Murs indestructibles sur tout le pourtour
  for (let x = 0; x < width; x++) {
    setTile(map.tiles, { x, y: 0 }, TileType.WALL);
    setTile(map.tiles, { x, y: height - 1 }, TileType.WALL);
  }
  for (let y = 0; y < height; y++) {
    setTile(map.tiles, { x: 0, y }, TileType.WALL);
    setTile(map.tiles, { x: width - 1, y }, TileType.WALL);
  }

  // Deux murs cassables d'exemple
  setTile(map.tiles, { x: Math.floor(width * 0.4), y: 2 }, TileType.WALL_DESTRUCTIBLE);
  setTile(map.tiles, { x: Math.floor(width * 0.6), y: height - 4 }, TileType.WALL_DESTRUCTIBLE);

  // Spawns dans les quatre coins intérieurs
  setTile(map.tiles, { x: 1, y: 1 }, TileType.SPAWN);
  setTile(map.tiles, { x: width - 2, y: 1 }, TileType.SPAWN);
  setTile(map.tiles, { x: 1, y: height - 2 }, TileType.SPAWN);
  setTile(map.tiles, { x: width - 2, y: height - 2 }, TileType.SPAWN);

  // spawnPoints déduit de la grille, jamais saisi à la main
  map.spawnPoints = findSpawnPoints(map.tiles);

  return map;
}
