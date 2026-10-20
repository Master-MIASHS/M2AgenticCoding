import { TileType, type GameMap, type Tile } from '../../types/Map';
import type { Position } from '../../types/Position';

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
export function isInBounds(pos: Position, width: number, height: number): boolean {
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
 * Transforme tout le pourtour de la grille en WALL (mur indestructible).
 * De vraies cases de la grille, comme n'importe quelle autre — pas une
 * bordure décorative — pour que la logique de collision (Core/Rules)
 * puisse vérifier le type de case sans traiter le bord de la carte comme
 * un cas particulier. Sert de base commune à tous les algorithmes de
 * génération (random, DFS, Prim, automate cellulaire).
 */
export function addBorderWalls(tiles: Tile[][], width: number, height: number): void {
  for (let x = 0; x < width; x++) {
    setTile(tiles, { x, y: 0 }, TileType.WALL);
    setTile(tiles, { x, y: height - 1 }, TileType.WALL);
  }
  for (let y = 0; y < height; y++) {
    setTile(tiles, { x: 0, y }, TileType.WALL);
    setTile(tiles, { x: width - 1, y }, TileType.WALL);
  }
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

/**
 * Vérifie que tous les spawnPoints donnés sont mutuellement accessibles en
 * ne traversant que des cases FLOOR ou SPAWN (un mur cassable bloque le
 * chemin tant qu'il n'a pas été détruit par une bombe, donc on ne le compte
 * pas comme praticable ici — c'est une garantie "accessible sans bombe").
 *
 * BFS classique à partir du premier spawn ; utilisé à trois endroits :
 * - par chaque algorithme de génération, pour re-tirer tant que la carte
 *   produite n'est pas valide (voir algorithms/random.ts) ;
 * - par generateMap(), dans sa propre boucle de retry ;
 * - par testAlgorithmContract(), pour vérifier n'importe quel algorithme.
 */
export function isMapFullyAccessible(tiles: Tile[][], spawnPoints: Position[]): boolean {
  if (spawnPoints.length === 0) {
    return false;
  }

  const height = tiles.length;
  const width = tiles[0]?.length ?? 0;

  const isWalkable = (pos: Position): boolean => {
    const tile = getTile(tiles, pos);
    return tile === TileType.FLOOR || tile === TileType.SPAWN;
  };

  const visited: boolean[][] = Array.from({ length: height }, () => new Array(width).fill(false));
  const start = spawnPoints[0];

  if (!isWalkable(start)) {
    return false;
  }

  const queue: Position[] = [start];
  visited[start.y][start.x] = true;

  while (queue.length > 0) {
    const current = queue.shift() as Position;
    const neighbors: Position[] = [
      { x: current.x + 1, y: current.y },
      { x: current.x - 1, y: current.y },
      { x: current.x, y: current.y + 1 },
      { x: current.x, y: current.y - 1 },
    ];

    for (const neighbor of neighbors) {
      if (
        isInBounds(neighbor, width, height) &&
        !visited[neighbor.y][neighbor.x] &&
        isWalkable(neighbor)
      ) {
        visited[neighbor.y][neighbor.x] = true;
        queue.push(neighbor);
      }
    }
  }

  return spawnPoints.every((p) => visited[p.y]?.[p.x]);
}
