import { TileType, type GameMap } from '../../../types/Map';
import type { Position } from '../../../types/Position';
import { createEmptyMap, findSpawnPoints, setTile } from '../grid';
import {
  assertMazeDimensions,
  cellKey,
  enrichMaze,
  isMazeCell,
  MAZE_DIRECTIONS,
  mazeCornerSpawns,
  type MazeEnrichment,
} from '../maze';
import { createRng, type Rng } from '../rng';

export interface PrimMapOptions {
  width: number;
  height: number;
  rng?: Rng;
}

/**
 * Palier Moyen : quelques boucles, une zone ouverte sur 13x11, et les 3/4 des
 * murs restants entre deux cellules en caisses (le Lobby promet « davantage
 * de blocs à détruire »). Moins chargé que le DFS (Difficile).
 */
const PRIM_ENRICHMENT: MazeEnrichment = { braidRatio: 0.15, cellsPerOpenArea: 30, crateRatio: 0.75 };

/** Index tiré au hasard dans [0, length), borné au cas où rng() renverrait 1. */
function randomIndex(rng: Rng, length: number): number {
  return Math.min(length - 1, Math.floor(rng() * length));
}

function neighbourCells(cell: Position, width: number, height: number): Position[] {
  return MAZE_DIRECTIONS.map((direction) => ({
    x: cell.x + direction.x,
    y: cell.y + direction.y,
  })).filter((pos) => isMazeCell(pos, width, height));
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
 * Ensuite enrichMaze (maze.ts) rouvre quelques murs (boucles), ouvre une zone
 * 2x2 ou 3x3 et transforme une partie des murs restants entre deux cellules
 * en caisses. Les casser ouvre des raccourcis, mais les spawns n'en ont pas
 * besoin pour communiquer. La bordure et les piliers (coordonnées paires, hors
 * zone ouverte) restent indestructibles.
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

  // Boucles, zone ouverte et caisses, sans reboucher l'arbre (voir maze.ts).
  enrichMaze(map.tiles, width, height, rng, PRIM_ENRICHMENT);

  // Spawns : les quatre cellules des coins. Toutes les cellules font partie
  // de l'arbre, jamais rebouché : les spawns communiquent sans casser de mur.
  for (const spawn of mazeCornerSpawns(width, height)) {
    setTile(map.tiles, spawn, TileType.SPAWN);
  }

  map.spawnPoints = findSpawnPoints(map.tiles);
  return map;
}
