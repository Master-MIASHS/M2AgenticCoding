import { TileType, type GameMap } from '../../../types/Map';
import type { Position } from '../../../types/Position';
import { createEmptyMap, findSpawnPoints, setTile } from '../grid';
type RandomSource = () => number;

export interface DfsMapOptions {
  width: number;
  height: number;
  rng?: RandomSource;
}

const MIN_SIZE = 5;

const DIRECTIONS: readonly Position[] = [
  { x: 2, y: 0 },
  { x: -2, y: 0 },
  { x: 0, y: 2 },
  { x: 0, y: -2 },
];

function assertOptions(options: DfsMapOptions): void {
  if (
    !Number.isInteger(options.width) ||
    !Number.isInteger(options.height) ||
    options.width < MIN_SIZE ||
    options.height < MIN_SIZE
  ) {
    throw new RangeError(`DFS maps require integer dimensions >= ${MIN_SIZE}`);
  }
}

function key(pos: Position): string {
  return `${pos.x},${pos.y}`;
}

function shuffledDirections(rng: RandomSource): Position[] {
  const directions = [...DIRECTIONS];

  for (let i = directions.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [directions[i], directions[j]] = [directions[j], directions[i]];
  }

  return directions;
}

function isCarvableCell(pos: Position, width: number, height: number): boolean {
  return pos.x > 0 && pos.x < width - 1 && pos.y > 0 && pos.y < height - 1;
}

function openSpawnExit(map: GameMap, spawn: Position): void {
  const candidates: Position[] = [
    { x: spawn.x + 1, y: spawn.y },
    { x: spawn.x - 1, y: spawn.y },
    { x: spawn.x, y: spawn.y + 1 },
    { x: spawn.x, y: spawn.y - 1 },
  ];

  for (const candidate of candidates) {
    if (isCarvableCell(candidate, map.width, map.height)) {
      setTile(map.tiles, candidate, TileType.FLOOR);
    }
  }
}

/**
 * Generates a perfect maze with iterative DFS / recursive backtracking.
 *
 * The algorithm starts from an all-wall grid and carves passages between
 * odd-coordinate cells. Using an explicit stack avoids recursion-depth
 * problems on larger supported maps.
 */
export function generateDfsMap(options: DfsMapOptions): GameMap {
  assertOptions(options);

  const { width, height, rng = Math.random } = options;
  const map = createEmptyMap(width, height);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      setTile(map.tiles, { x, y }, TileType.WALL);
    }
  }

  const start: Position = { x: 1, y: 1 };
  const visited = new Set<string>([key(start)]);
  const stack: Position[] = [start];
  setTile(map.tiles, start, TileType.FLOOR);

  while (stack.length > 0) {
    const current = stack[stack.length - 1];
    const next = shuffledDirections(rng)
      .map((direction) => ({
        x: current.x + direction.x,
        y: current.y + direction.y,
      }))
      .find((candidate) => isCarvableCell(candidate, width, height) && !visited.has(key(candidate)));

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
    visited.add(key(next));
    stack.push(next);
  }

  const farX = width % 2 === 0 ? width - 3 : width - 2;
  const farY = height % 2 === 0 ? height - 3 : height - 2;
  const spawns: Position[] = [
  start,
  { x: farX, y: 1 },
  { x: 1, y: farY },
  { x: farX, y: farY },
];

  for (const spawn of spawns) {
    openSpawnExit(map, spawn);
    setTile(map.tiles, spawn, TileType.SPAWN);
  }

  map.spawnPoints = findSpawnPoints(map.tiles);
  return map;
}
