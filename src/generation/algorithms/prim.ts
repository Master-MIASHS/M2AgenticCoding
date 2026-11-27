import { TileType, type GameMap } from '../../../types/Map';
import type { Position } from '../../../types/Position';
import { createEmptyMap, findSpawnPoints, getTile, setTile } from '../grid';
import { assertMazeDimensions, cellKey, MAZE_DIRECTIONS, mazeCornerSpawns } from '../maze';
import { createRng, type Rng } from '../rng';

export interface PrimMapOptions {
  width: number;
  height: number;
  rng?: Rng;
}

/**
 * Part des murs restants entre deux cellules qui deviennent cassables.
 * Le niveau Moyen du Lobby promet « davantage de blocs à détruire ».
 */
const DESTRUCTIBLE_RATIO = 0.5;

/** Index tiré au hasard dans [0, length), borné au cas où rng() renverrait 1. */
function randomIndex(rng: Rng, length: number): number {
  return Math.min(length - 1, Math.floor(rng() * length));
}

/** Une cellule est une case de coordonnées impaires, à l'intérieur de la bordure. */
function isCell(pos: Position, width: number, height: number): boolean {
  return (
    pos.x % 2 === 1 &&
    pos.y % 2 === 1 &&
    pos.x < width - 1 &&
    pos.y < height - 1
  );
}

function neighbourCells(cell: Position, width: number, height: number): Position[] {
  return MAZE_DIRECTIONS.map((direction) => ({
    x: cell.x + direction.x,
    y: cell.y + direction.y,
  })).filter((pos) => isCell(pos, width, height));
}

/**
 * Génère un labyrinthe parfait avec l'algorithme de Prim randomisé (palier Moyen).
 *
 * On part d'une grille pleine de murs et le labyrinthe grandit depuis (1, 1).
 * À chaque tour, on tire au hasard une cellule de la « frontière » (les
 * cellules voisines du labyrinthe qui n'y sont pas encore), on la relie à une
 * cellule déjà dans le labyrinthe en cassant le mur entre les deux, puis on
 * ajoute ses voisines à la frontière. Comme le tirage porte sur toute la
 * frontière, le labyrinthe pousse dans toutes les directions à la fois :
 * beaucoup d'embranchements et de petits culs-de-sac, là où le DFS creuse de
 * longs couloirs.
 *
 * Ensuite, une partie des murs restants entre deux cellules devient cassable.
 * Les casser ouvre des raccourcis, mais les spawns n'en ont pas besoin pour
 * communiquer. La bordure et les piliers (coordonnées paires) restent
 * indestructibles.
 *
 * La géométrie des cellules (dimensions minimales, directions, coins de
 * spawn) est partagée avec le DFS dans maze.ts.
 */
export function generatePrimMap(options: PrimMapOptions): GameMap {
  assertMazeDimensions(options.width, options.height);

  const { width, height, rng = createRng(Date.now()) } = options;
  const map = createEmptyMap(width, height);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      setTile(map.tiles, { x, y }, TileType.WALL);
    }
  }

  const start: Position = { x: 1, y: 1 };
  const inMaze = new Set<string>([cellKey(start)]);
  const frontier: Position[] = [];
  const inFrontier = new Set<string>();
  setTile(map.tiles, start, TileType.FLOOR);

  const addToFrontier = (cell: Position): void => {
    for (const next of neighbourCells(cell, width, height)) {
      const nextKey = cellKey(next);
      if (!inMaze.has(nextKey) && !inFrontier.has(nextKey)) {
        frontier.push(next);
        inFrontier.add(nextKey);
      }
    }
  };

  addToFrontier(start);

  while (frontier.length > 0) {
    // Tirage d'une cellule de la frontière, retirée en l'échangeant avec la dernière.
    const index = randomIndex(rng, frontier.length);
    const cell = frontier[index];
    frontier[index] = frontier[frontier.length - 1];
    frontier.pop();
    inFrontier.delete(cellKey(cell));

    // On la relie à l'une de ses voisines déjà dans le labyrinthe.
    const linked = neighbourCells(cell, width, height).filter((pos) => inMaze.has(cellKey(pos)));
    const target = linked[randomIndex(rng, linked.length)];
    setTile(map.tiles, { x: (cell.x + target.x) / 2, y: (cell.y + target.y) / 2 }, TileType.FLOOR);
    setTile(map.tiles, cell, TileType.FLOOR);
    inMaze.add(cellKey(cell));
    addToFrontier(cell);
  }

  // Murs cassables : parmi les murs restants situés entre deux cellules.
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      // Une seule coordonnée paire = mur entre deux cellules (sinon cellule ou pilier).
      if (x % 2 === y % 2) continue;
      const pos = { x, y };
      if (getTile(map.tiles, pos) !== TileType.WALL) continue;
      const horizontal = x % 2 === 0;
      const before = horizontal ? { x: x - 1, y } : { x, y: y - 1 };
      const after = horizontal ? { x: x + 1, y } : { x, y: y + 1 };
      if (isCell(before, width, height) && isCell(after, width, height) && rng() < DESTRUCTIBLE_RATIO) {
        setTile(map.tiles, pos, TileType.WALL_DESTRUCTIBLE);
      }
    }
  }

  // Spawns : les quatre cellules des coins. Toutes les cellules font partie
  // du labyrinthe, donc les spawns communiquent tous sans casser de mur.
  for (const spawn of mazeCornerSpawns(width, height)) {
    setTile(map.tiles, spawn, TileType.SPAWN);
  }

  map.spawnPoints = findSpawnPoints(map.tiles);
  return map;
}
