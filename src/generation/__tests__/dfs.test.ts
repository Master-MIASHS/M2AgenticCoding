import { describe, expect, it } from 'vitest';
import { TileType, type GameMap } from '../../../types/Map';
import type { Position } from '../../../types/Position';
import { generateDfsMap } from '../algorithms/dfs';

// Test-local deterministic source; does not define the shared Maps RNG contract.
function seededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function neighbours({ x, y }: Position): Position[] {
  return [{ x: x + 1, y }, { x: x - 1, y }, { x, y: y + 1 }, { x, y: y - 1 }];
}

function isWalkable(map: GameMap, { x, y }: Position): boolean {
  const tile = map.tiles[y]?.[x];
  return tile === TileType.FLOOR || tile === TileType.SPAWN;
}

function reachableFrom(map: GameMap, start: Position): Set<string> {
  const reached = new Set<string>([`${start.x},${start.y}`]);
  const queue = [start];
  for (let i = 0; i < queue.length; i++) {
    for (const pos of neighbours(queue[i])) {
      const key = `${pos.x},${pos.y}`;
      if (isWalkable(map, pos) && !reached.has(key)) {
        reached.add(key);
        queue.push(pos);
      }
    }
  }
  return reached;
}

function countWalkableGraph(map: GameMap): { vertices: number; edges: number } {
  let vertices = 0;
  let edges = 0;
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      if (!isWalkable(map, { x, y })) continue;
      vertices++;
      // Count each undirected edge once.
      if (isWalkable(map, { x: x + 1, y })) edges++;
      if (isWalkable(map, { x, y: y + 1 })) edges++;
    }
  }
  return { vertices, edges };
}

describe('generateDfsMap', () => {
  it.each([[5, 5], [6, 6], [7, 7], [10, 10], [15, 13], [12, 7], [7, 12], [5, 14]])(
    'keeps dimensions, walls and four connected spawns for %i x %i',
    (width, height) => {
      for (const seed of [0, 1, 42, 2026]) {
        const map = generateDfsMap({ width, height, rng: seededRng(seed) });
        expect(map.width).toBe(width);
        expect(map.height).toBe(height);
        expect(map.tiles).toHaveLength(height);
        const scannedSpawns: Position[] = [];
        for (let y = 0; y < height; y++) {
          expect(map.tiles[y]).toHaveLength(width);
          for (let x = 0; x < width; x++) {
            if (x === 0 || y === 0 || x === width - 1 || y === height - 1) {
              expect(map.tiles[y][x]).toBe(TileType.WALL);
            }
            if (map.tiles[y][x] === TileType.SPAWN) scannedSpawns.push({ x, y });
          }
        }
        expect(scannedSpawns).toHaveLength(4);
        expect(map.spawnPoints).toEqual(scannedSpawns);
        expect(new Set(map.spawnPoints.map(({ x, y }) => `${x},${y}`)).size).toBe(4);
        for (const spawn of map.spawnPoints) {
          const reached = reachableFrom(map, spawn);
          for (const other of map.spawnPoints) {
            expect(reached.has(`${other.x},${other.y}`)).toBe(true);
          }
          expect(neighbours(spawn).some((pos) => isWalkable(map, pos))).toBe(true);
        }
      }
    },
  );

  it.each([[4, 5], [5, 4], [0, 5], [-1, 5], [5.5, 7], [7, 5.5], [NaN, 5], [5, Infinity]])(
    'rejects invalid dimensions %s x %s',
    (width, height) => {
      expect(() => generateDfsMap({ width, height })).toThrow(RangeError);
    },
  );

  it('reproduces the complete map with independent RNGs using the same seed', () => {
    const first = generateDfsMap({ width: 15, height: 12, rng: seededRng(42) });
    const second = generateDfsMap({ width: 15, height: 12, rng: seededRng(42) });
    expect(second).toEqual(first);
    expect(second.tiles).not.toBe(first.tiles);
  });

  it('keeps the minimum 5 x 5 map connected without the former spawn-exit cycle', () => {
    const map = generateDfsMap({ width: 5, height: 5, rng: seededRng(42) });
    const { vertices, edges } = countWalkableGraph(map);
    expect(reachableFrom(map, map.spawnPoints[0]).size).toBe(vertices);
    expect(vertices).toBe(7);
    expect(edges).toBe(6);
    expect(map.tiles[2][2]).toBe(TileType.WALL);
  });

  it('produces a connected acyclic walkable graph across parities, rectangles and RNG orders', () => {
    // Bounded regression matrix complements the proof for arbitrary supported sizes.
    for (let width = 5; width <= 20; width++) {
      for (let height = 5; height <= 20; height++) {
        for (const rng of [seededRng(0), seededRng(42), () => 0, () => 0.999999]) {
          const map = generateDfsMap({ width, height, rng });
          const { vertices, edges } = countWalkableGraph(map);
          const cells = Math.floor((width - 1) / 2) * Math.floor((height - 1) / 2);
          expect(vertices).toBe(2 * cells - 1);
          // Connectivity plus E = V - 1 proves this undirected graph is a tree.
          expect(reachableFrom(map, map.spawnPoints[0]).size).toBe(vertices);
          expect(edges).toBe(vertices - 1);
          expect(map.spawnPoints).toHaveLength(4);
          for (const spawn of map.spawnPoints) {
            expect(spawn.x % 2).toBe(1);
            expect(spawn.y % 2).toBe(1);
            expect(neighbours(spawn).some((pos) => isWalkable(map, pos))).toBe(true);
          }
        }
      }
    }
  });
});
