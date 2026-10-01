import { TileType, type GameMap, type Tile } from '../../../types/Map';
import type { Position } from '../../../types/Position';
import { createEmptyMap, findSpawnPoints, setTile } from '../grid';

type RandomSource = () => number;

export interface CellularAutomataOptions {
  width: number;
  height: number;
  rng?: RandomSource;
}

const MIN_SIZE = 5;
const INITIAL_WALL_PROBABILITY = 0.45;
const SMOOTHING_STEPS = 5;
const SPAWN_COUNT = 4;

const NEIGHBORS: readonly Position[] = [
  { x: -1, y: -1 },
  { x: 0, y: -1 },
  { x: 1, y: -1 },
  { x: -1, y: 0 },
  { x: 1, y: 0 },
  { x: -1, y: 1 },
  { x: 0, y: 1 },
  { x: 1, y: 1 },
];

const CARDINAL_DIRECTIONS: readonly Position[] = [
  { x: 0, y: -1 },
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
];

function assertOptions({ width, height }: CellularAutomataOptions): void {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < MIN_SIZE || height < MIN_SIZE) {
    throw new RangeError(`Cellular automata maps require integer dimensions >= ${MIN_SIZE}`);
  }
}

function isBorder(x: number, y: number, width: number, height: number): boolean {
  return x === 0 || y === 0 || x === width - 1 || y === height - 1;
}

function countNeighborWalls(tiles: Tile[][], x: number, y: number): number {
  return NEIGHBORS.reduce((count, offset) => {
    const tile = tiles[y + offset.y]?.[x + offset.x];
    return count + (tile === undefined || tile === TileType.WALL ? 1 : 0);
  }, 0);
}

function smooth(tiles: Tile[][]): Tile[][] {
  return tiles.map((row, y) =>
    row.map((_, x) => {
      if (isBorder(x, y, tiles[0].length, tiles.length)) {
        return TileType.WALL;
      }
      return countNeighborWalls(tiles, x, y) >= 5 ? TileType.WALL : TileType.FLOOR;
    }),
  );
}

function key({ x, y }: Position): string {
  return `${x},${y}`;
}

function largestFloorRegion(tiles: Tile[][]): Position[] {
  const visited = new Set<string>();
  let largest: Position[] = [];

  for (let y = 1; y < tiles.length - 1; y++) {
    for (let x = 1; x < tiles[y].length - 1; x++) {
      const start = { x, y };
      if (tiles[y][x] !== TileType.FLOOR || visited.has(key(start))) {
        continue;
      }

      const region: Position[] = [];
      const queue: Position[] = [start];
      visited.add(key(start));

      for (let index = 0; index < queue.length; index++) {
        const current = queue[index];
        region.push(current);

        for (const direction of CARDINAL_DIRECTIONS) {
          const next = { x: current.x + direction.x, y: current.y + direction.y };
          if (tiles[next.y]?.[next.x] === TileType.FLOOR && !visited.has(key(next))) {
            visited.add(key(next));
            queue.push(next);
          }
        }
      }

      if (region.length > largest.length) {
        largest = region;
      }
    }
  }

  return largest;
}

function manhattan(a: Position, b: Position): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

function chooseSpawnPoints(region: Position[]): Position[] {
  const ordered = [...region].sort((a, b) => a.y - b.y || a.x - b.x);
  const selected: Position[] = [ordered[0]];

  while (selected.length < SPAWN_COUNT) {
    let best: Position | undefined;
    let bestDistance = -1;

    for (const candidate of ordered) {
      if (selected.some((spawn) => spawn.x === candidate.x && spawn.y === candidate.y)) {
        continue;
      }
      const distance = Math.min(...selected.map((spawn) => manhattan(candidate, spawn)));
      if (distance > bestDistance) {
        best = candidate;
        bestDistance = distance;
      }
    }

    if (!best) {
      throw new Error('Unable to place four distinct spawns');
    }
    selected.push(best);
  }

  return selected;
}

/** Génère une carte organique avec quatre spawns dans une même zone accessible. */
export function generateCellularAutomataMap(options: CellularAutomataOptions): GameMap {
  assertOptions(options);
  const { width, height, rng = Math.random } = options;
  const map = createEmptyMap(width, height);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const tile = isBorder(x, y, width, height) || rng() < INITIAL_WALL_PROBABILITY
        ? TileType.WALL
        : TileType.FLOOR;
      setTile(map.tiles, { x, y }, tile);
    }
  }

  for (let step = 0; step < SMOOTHING_STEPS; step++) {
    map.tiles = smooth(map.tiles);
  }

  // Garantit une petite zone libre même si le bruit initial produit trop de murs.
  const centerX = Math.floor(width / 2);
  const centerY = Math.floor(height / 2);
  for (let y = centerY - 1; y <= centerY + 1; y++) {
    for (let x = centerX - 1; x <= centerX + 1; x++) {
      if (!isBorder(x, y, width, height)) {
        setTile(map.tiles, { x, y }, TileType.FLOOR);
      }
    }
  }

  const region = largestFloorRegion(map.tiles);
  for (const spawn of chooseSpawnPoints(region)) {
    setTile(map.tiles, spawn, TileType.SPAWN);
  }
  map.spawnPoints = findSpawnPoints(map.tiles);

  return map;
}
