import type { GameMap } from '../../types/Map';
import { TileType } from '../../types/Map';
import { createEmptyMap, setTile, findSpawnPoints } from './grid';
import { createRng } from './rng';
import { generateDfsMaze } from './algorithms/dfsMaze';

export interface GenerateMapOptions {
  width: number;
  height: number;
  /**
   * Difficulté du niveau — pilote l'algorithme de génération.
   * - 'Facile' / 'Moyen' : labyrinthe DFS (cette PR)
   * - 'Difficile' : géré par la PR #225 (DFS couloirs longs)
   * Absent → labyrinthe DFS par défaut.
   */
  difficulty?: string;
  /** Seed pour le PRNG. Même seed → même carte. Absente → aléatoire. */
  seed?: number;
}

/** Seed fixe par niveau : même niveau → même labyrinthe à chaque partie. */
const LEVEL_SEEDS: Record<string, number> = {
  Facile: 42,
  Moyen: 2,
};

/**
 * Construit une carte jouable.
 *
 * - POurtout : murs indestructibles (WALL) — le joueur ne peut pas sortir.
 * - Intérieur : labyrinthe de murs cassants (WALL_DESTRUCTIBLE) généré par
 *   DFS (recursive backtracking). Le labyrinthe est parfaitement connexe.
 * - Spawns : 4 coins intérieurs (cases SPAWN).
 *
 * La difficulté 'Difficile' sera prise en charge par la PR #225.
 * En attendant, toute difficulté inconnue retombe sur le labyrinthe DFS.
 */
export function generateMap({ width, height, difficulty, seed }: GenerateMapOptions): GameMap {
  const map = createEmptyMap(width, height);

  // POurtout indestructible.
  for (let x = 0; x < width; x++) {
    setTile(map.tiles, { x, y: 0 }, TileType.WALL);
    setTile(map.tiles, { x, y: height - 1 }, TileType.WALL);
  }
  for (let y = 0; y < height; y++) {
    setTile(map.tiles, { x: 0, y }, TileType.WALL);
    setTile(map.tiles, { x: width - 1, y }, TileType.WALL);
  }

  // Labyrinthe DFS à l'intérieur du périmètre.
  // On passe la grille interne (sans le périmètre) au générateur.
  const rng = createRng(seed ?? LEVEL_SEEDS[difficulty ?? ''] ?? 0);
  generateDfsMaze(map.tiles, width, height, rng);

  // Ré-applique le périmètre (le DFS peut avoir écrasé les bords).
  for (let x = 0; x < width; x++) {
    setTile(map.tiles, { x, y: 0 }, TileType.WALL);
    setTile(map.tiles, { x, y: height - 1 }, TileType.WALL);
  }
  for (let y = 0; y < height; y++) {
    setTile(map.tiles, { x: 0, y }, TileType.WALL);
    setTile(map.tiles, { x: width - 1, y }, TileType.WALL);
  }

  // Spawns dans les quatre coins intérieurs — garantis en FLOOR.
  const corners = [
    { x: 1, y: 1 },
    { x: width - 2, y: 1 },
    { x: 1, y: height - 2 },
    { x: width - 2, y: height - 2 },
  ];
  for (const pos of corners) {
    setTile(map.tiles, pos, TileType.SPAWN);
  }
  // Assure que les cases adjacentes aux spawns sont traversables.
  for (const pos of corners) {
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const adj = { x: pos.x + dx, y: pos.y + dy };
      if (
        adj.x > 0 && adj.x < width - 1 &&
        adj.y > 0 && adj.y < height - 1 &&
        map.tiles[adj.y][adj.x] === TileType.WALL_DESTRUCTIBLE
      ) {
        setTile(map.tiles, adj, TileType.FLOOR);
      }
    }
  }

  // spawnPoints déduit de la grille.
  map.spawnPoints = findSpawnPoints(map.tiles);

  return map;
}
