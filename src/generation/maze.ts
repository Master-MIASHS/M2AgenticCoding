import { TileType, type Tile } from '../../types/Map';
import type { Position } from '../../types/Position';
import type { Rng } from './rng';

/** Shared geometry for odd-cell mazes (DFS and Prim), including even-sized grids. */
export const MIN_MAZE_SIZE = 5;
export const MAZE_DIRECTIONS: readonly Position[] = [
  { x: 2, y: 0 }, { x: -2, y: 0 }, { x: 0, y: 2 }, { x: 0, y: -2 },
];

export function assertMazeDimensions(width: number, height: number): void {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < MIN_MAZE_SIZE || height < MIN_MAZE_SIZE) {
    throw new RangeError(`Maze maps require integer dimensions >= ${MIN_MAZE_SIZE}`);
  }
}

export function cellKey({ x, y }: Position): string {
  return `${x},${y}`;
}

/** Four distinct corners of the carved cell network; dimensions must be validated first. */
export function mazeCornerSpawns(width: number, height: number): Position[] {
  const farX = width % 2 === 0 ? width - 3 : width - 2;
  const farY = height % 2 === 0 ? height - 3 : height - 2;
  return [{ x: 1, y: 1 }, { x: farX, y: 1 }, { x: 1, y: farY }, { x: farX, y: farY }];
}

/** Une cellule : case de coordonnées impaires, à l'intérieur de la bordure. */
export function isMazeCell({ x, y }: Position, width: number, height: number): boolean {
  return x % 2 === 1 && y % 2 === 1 && x < width - 1 && y < height - 1;
}

/** Réglages de enrichMaze, propres à chaque difficulté. */
export interface MazeEnrichment {
  /** Part des murs entre deux cellules (hors arbre creusé) rouverts en sol : chacun crée une boucle. */
  braidRatio: number;
  /** Une zone ouverte (2x2 ou 3x3) par tranche de ce nombre de cellules. */
  cellsPerOpenArea: number;
  /** Part des murs restants entre deux cellules qui deviennent des caisses cassables. */
  crateRatio: number;
}

/** Mélange de Fisher-Yates en place, avec le rng partagé. */
function shuffle<T>(items: T[], rng: Rng): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor(rng() * (i + 1)));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

/** Murs (WALL) situés entre deux cellules, dans l'ordre de lecture. */
function wallsBetweenCells(tiles: Tile[][], width: number, height: number): Position[] {
  const walls: Position[] = [];
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      // Une seule coordonnée paire = mur entre deux cellules (sinon cellule ou pilier).
      if (x % 2 === y % 2 || tiles[y][x] !== TileType.WALL) continue;
      const horizontal = x % 2 === 0;
      const before = horizontal ? { x: x - 1, y } : { x, y: y - 1 };
      const after = horizontal ? { x: x + 1, y } : { x, y: y + 1 };
      if (isMazeCell(before, width, height) && isMazeCell(after, width, height)) {
        walls.push({ x, y });
      }
    }
  }
  return walls;
}

/**
 * Rend un labyrinthe parfait (arbre creusé par Prim ou DFS) plus jouable,
 * sans jamais reboucher une case de l'arbre :
 *
 * 1. tressage : une part des murs entre deux cellules redevient du sol, ce
 *    qui ajoute autant de boucles praticables sans bombe ;
 * 2. zones ouvertes : quelques blocs 2x2 ou 3x3 (coin haut-gauche sur une
 *    cellule) passent en sol, pilier compris, loin des spawns ;
 * 3. caisses : une part fixe des murs restants entre deux cellules devient
 *    WALL_DESTRUCTIBLE (nombre exact, pas un tirage par mur, pour qu'aucune
 *    graine ne tombe sur une carte presque vide).
 *
 * L'arbre reste intact, donc les spawns restent reliés sans casser de caisse
 * (contrat commun) et chacun garde le couloir libre qui le relie aux autres.
 * La bordure et les piliers hors zones ouvertes restent des WALL. À appeler
 * après le creusement et avant de poser les SPAWN.
 */
export function enrichMaze(
  tiles: Tile[][],
  width: number,
  height: number,
  rng: Rng,
  settings: MazeEnrichment,
): void {
  const braidable = shuffle(wallsBetweenCells(tiles, width, height), rng);
  const braidCount = Math.floor(settings.braidRatio * braidable.length);
  for (const { x, y } of braidable.slice(0, braidCount)) {
    tiles[y][x] = TileType.FLOOR;
  }

  const cells = Math.floor((width - 1) / 2) * Math.floor((height - 1) / 2);
  const spawns = mazeCornerSpawns(width, height);
  for (let area = 0; area < Math.floor(cells / settings.cellsPerOpenArea); area++) {
    const size = rng() < 0.5 ? 2 : 3;
    const corners: Position[] = [];
    for (let y = 1; y + size - 1 <= height - 2; y += 2) {
      for (let x = 1; x + size - 1 <= width - 2; x += 2) {
        const coversSpawn = spawns.some((s) => s.x >= x && s.x < x + size && s.y >= y && s.y < y + size);
        if (!coversSpawn) corners.push({ x, y });
      }
    }
    if (corners.length === 0) break;
    const corner = corners[Math.min(corners.length - 1, Math.floor(rng() * corners.length))];
    for (let y = corner.y; y < corner.y + size; y++) {
      for (let x = corner.x; x < corner.x + size; x++) {
        tiles[y][x] = TileType.FLOOR;
      }
    }
  }

  const remaining = shuffle(wallsBetweenCells(tiles, width, height), rng);
  const crateCount = Math.round(settings.crateRatio * remaining.length);
  for (const { x, y } of remaining.slice(0, crateCount)) {
    tiles[y][x] = TileType.WALL_DESTRUCTIBLE;
  }
}
