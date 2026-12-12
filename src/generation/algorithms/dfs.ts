import { TileType, type GameMap } from '../../../types/Map';
import type { Position } from '../../../types/Position';
import { createEmptyMap, findSpawnPoints, setTile } from '../grid';
import { createRng, type Rng } from '../rng';
import {
  assertMazeDimensions,
  cellKey,
  enrichMaze,
  MAZE_DIRECTIONS,
  mazeCornerSpawns,
  type MazeEnrichment,
} from '../maze';

export interface DfsMapOptions {
  width: number;
  height: number;
  rng?: Rng;
}

/**
 * Palier Difficile : plus de boucles, de zones ouvertes et de caisses que
 * Prim (Moyen). Sur 15x13 (42 cellules, ~30 murs hors arbre) : 6 boucles,
 * 2 zones ouvertes et au moins 12 caisses quelle que soit la graine.
 */
const DFS_ENRICHMENT: MazeEnrichment = { braidRatio: 0.2, cellsPerOpenArea: 20, crateRatio: 0.85 };

function shuffledDirections(rng: Rng): Position[] {
  const directions = [...MAZE_DIRECTIONS];

  for (let i = directions.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [directions[i], directions[j]] = [directions[j], directions[i]];
  }

  return directions;
}

function isCarvableCell(pos: Position, width: number, height: number): boolean {
  return pos.x > 0 && pos.x < width - 1 && pos.y > 0 && pos.y < height - 1;
}

/**
 * Generates the Hard maze: a DFS / recursive-backtracking spanning tree,
 * then braided with enrichMaze (maze.ts) so it has loops, open areas and
 * its own destructible crates.
 *
 * The algorithm starts from an all-wall grid and carves passages between
 * odd-coordinate cells. Using an explicit stack avoids recursion-depth
 * problems on larger supported maps. The carved tree is never re-walled, so
 * the four spawns stay connected without breaking any crate.
 */
export function generateDfsMap(options: DfsMapOptions): GameMap {
  assertMazeDimensions(options.width, options.height);

  const { width, height, rng = createRng(Date.now()) } = options;
  const map = createEmptyMap(width, height);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      setTile(map.tiles, { x, y }, TileType.WALL);
    }
  }

  const start: Position = { x: 1, y: 1 };
  const visited = new Set<string>([cellKey(start)]);
  const stack: Position[] = [start];
  setTile(map.tiles, start, TileType.FLOOR);

  while (stack.length > 0) {
    const current = stack[stack.length - 1];
    const next = shuffledDirections(rng)
      .map((direction) => ({
        x: current.x + direction.x,
        y: current.y + direction.y,
      }))
      .find((candidate) => isCarvableCell(candidate, width, height) && !visited.has(cellKey(candidate)));

    if (!next) {
      stack.pop();
      continue;
    }

    const between = {
      x: current.x + (next.x - current.x) / 2,
      y: current.y + (next.y - current.y) / 2,
    };

    setTile(map.tiles, between, TileType.FLOOR);
    setTile(map.tiles, next, TileType.FLOOR);
    visited.add(cellKey(next));
    stack.push(next);
  }

  enrichMaze(map.tiles, width, height, rng, DFS_ENRICHMENT);

  for (const spawn of mazeCornerSpawns(width, height)) {
    setTile(map.tiles, spawn, TileType.SPAWN);
  }

  map.spawnPoints = findSpawnPoints(map.tiles);
  return map;
}
