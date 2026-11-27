import { describe, expect, it } from 'vitest';
import { TileType } from '../../../types/Map';
import { generateCellularAutomataMap } from '../algorithms/cellularAutomata';
import { createRng } from '../rng';
import { testAlgorithmContract } from './testAlgorithmContract';

testAlgorithmContract('cellularAutomata', generateCellularAutomataMap);

describe('generateCellularAutomataMap', () => {
  it('creates the requested dimensions with walls on the border', () => {
    const map = generateCellularAutomataMap({ width: 15, height: 13, rng: createRng(1) });
    expect(map.tiles).toHaveLength(13);
    expect(map.tiles.every((row) => row.length === 15)).toBe(true);
    expect(map.tiles[0].every((tile) => tile === TileType.WALL)).toBe(true);
    expect(map.tiles[12].every((tile) => tile === TileType.WALL)).toBe(true);
    expect(map.tiles.every((row) => row[0] === TileType.WALL && row[14] === TileType.WALL)).toBe(true);
  });

  it('rejects dimensions smaller than 5', () => {
    expect(() => generateCellularAutomataMap({ width: 4, height: 8 })).toThrow(RangeError);
  });

  it('adds destructible walls without replacing the spawns', () => {
    const map = generateCellularAutomataMap({ width: 20, height: 18, rng: createRng(1) });
    expect(map.tiles.flat()).toContain(TileType.WALL_DESTRUCTIBLE);
    expect(map.spawnPoints.every(({ x, y }) => map.tiles[y][x] === TileType.SPAWN)).toBe(true);
  });
});
