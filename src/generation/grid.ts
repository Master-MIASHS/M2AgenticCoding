import { TileType, type GameMap, type Tile } from "../../types/Map";
import type { Position } from "../../types/Position";

/**
 * Crée une grille vide : uniquement des cases FLOOR, aucun mur, aucun spawn.
 *
 * C'est la "première version de la grille" que toutes les équipes peuvent
 * utiliser dès maintenant pour tester leur propre code (afficher une carte
 * côté Phaser, déplacer un joueur côté Core/Rules, etc.) sans attendre un
 * vrai algorithme de génération.
 */
export function createEmptyGrid(width: number, height: number): Tile[][] {
  const tiles: Tile[][] = [];
  for (let y = 0; y < height; y++) {
    const row: Tile[] = [];
    for (let x = 0; x < width; x++) {
      row.push(TileType.FLOOR);
    }
    tiles.push(row);
  }
  return tiles;
}

/** Wrapper pratique : retourne une GameMap complète, sans spawn pour l'instant. */
export function createEmptyMap(width: number, height: number): GameMap {
  return {
    width,
    height,
    tiles: createEmptyGrid(width, height),
    spawnPoints: [],
  };
}

/** Vérifie qu'une position est bien dans les limites de la grille. */
export function isInBounds(
  pos: Position,
  width: number,
  height: number,
): boolean {
  return pos.x >= 0 && pos.x < width && pos.y >= 0 && pos.y < height;
}

/** Lecture sûre d'une case ; retourne undefined si hors grille. */
export function getTile(tiles: Tile[][], pos: Position): Tile | undefined {
  return tiles[pos.y]?.[pos.x];
}

/** Écriture d'une case. Ne fait rien si la position est hors grille. */
export function setTile(tiles: Tile[][], pos: Position, value: Tile): void {
  if (tiles[pos.y] && pos.x >= 0 && pos.x < tiles[pos.y].length) {
    tiles[pos.y][pos.x] = value;
  }
}

/** Copie profonde de la grille, utile pour les algorithmes qui la mutent en place. */
export function cloneGrid(tiles: Tile[][]): Tile[][] {
  return tiles.map((row) => [...row]);
}

/**
 * Parcourt la grille et retourne la position de toutes les cases SPAWN.
 * generateMap() s'en servira pour remplir GameMap.spawnPoints à partir de
 * la grille retournée par un algorithme.
 */
export function findSpawnPoints(tiles: Tile[][]): Position[] {
  const spawns: Position[] = [];
  for (let y = 0; y < tiles.length; y++) {
    for (let x = 0; x < tiles[y].length; x++) {
      if (tiles[y][x] === TileType.SPAWN) {
        spawns.push({ x, y });
      }
    }
  }
  return spawns;
}
