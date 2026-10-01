import { describe, expect, it } from 'vitest';
import { TileType, type Tile } from '../../../types/Map';
import type { Position } from '../../../types/Position';
import { generateCellularAutomataMap } from '../algorithms/cellularAutomata';

function seededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function reachableSpawnCount(tiles: Tile[][], start: Position): number {
  const queue = [start];
  const visited = new Set([`${start.x},${start.y}`]);
  let spawns = 0;

  for (let index = 0; index < queue.length; index++) {
    const current = queue[index];
    if (tiles[current.y][current.x] === TileType.SPAWN) {
      spawns++;
    }
    for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
      const next = { x: current.x + dx, y: current.y + dy };
      const tile = tiles[next.y]?.[next.x];
      const nextKey = `${next.x},${next.y}`;
      if ((tile === TileType.FLOOR || tile === TileType.SPAWN) && !visited.has(nextKey)) {
        visited.add(nextKey);
        queue.push(next);
      }
    }
  }

  return spawns;
}

describe('generateCellularAutomataMap', () => {
  it('creates the requested dimensions with walls on the border', () => {
    const map = generateCellularAutomataMap({ width: 15, height: 13, rng: seededRng(1) });
    expect(map.tiles).toHaveLength(13);
    expect(map.tiles.every((row) => row.length === 15)).toBe(true);
    expect(map.tiles[0].every((tile) => tile === TileType.WALL)).toBe(true);
    expect(map.tiles[12].every((tile) => tile === TileType.WALL)).toBe(true);
    expect(map.tiles.every((row) => row[0] === TileType.WALL && row[14] === TileType.WALL)).toBe(true);
  });

  it('places four mutually accessible spawns', () => {
    const map = generateCellularAutomataMap({ width: 15, height: 13, rng: seededRng(2) });
    expect(map.spawnPoints).toHaveLength(4);
    expect(reachableSpawnCount(map.tiles, map.spawnPoints[0])).toBe(4);
  });

  it('is deterministic when it receives the same random source', () => {
    const first = generateCellularAutomataMap({ width: 15, height: 13, rng: seededRng(42) });
    const second = generateCellularAutomataMap({ width: 15, height: 13, rng: seededRng(42) });
    expect(first).toEqual(second);
  });

  it('rejects dimensions smaller than 5', () => {
    expect(() => generateCellularAutomataMap({ width: 4, height: 8 })).toThrow(RangeError);
  });
});
