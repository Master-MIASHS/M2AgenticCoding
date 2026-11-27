import { TileType, type GameMap } from '../../../types/Map';
import type { Position } from '../../../types/Position';
import { createEmptyMap, findSpawnPoints, setTile } from '../grid';
import { createRng, type Rng } from '../rng';
import { assertMazeDimensions, cellKey, MAZE_DIRECTIONS, mazeCornerSpawns } from '../maze';

export interface DfsMapOptions {
  width: number;
  height: number;
  rng?: Rng;
}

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
 * Generates a perfect maze with iterative DFS / recursive backtracking.
 *
 * The algorithm starts from an all-wall grid and carves passages between
 * odd-coordinate cells. Using an explicit stack avoids recursion-depth
 * problems on larger supported maps.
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

  for (const spawn of mazeCornerSpawns(width, height)) {
    setTile(map.tiles, spawn, TileType.SPAWN);
  }

  map.spawnPoints = findSpawnPoints(map.tiles);
  return map;
}
