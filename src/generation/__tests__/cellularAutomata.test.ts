import { describe, expect, it, vi } from 'vitest';
import { TileType } from '../../../types/Map';
import { generateCellularAutomataMap } from '../algorithms/cellularAutomata';
import { generateMap } from '../generateMap';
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

  it('applique le lissage au bruit initial', () => {
    let draw = 0;
    const rng = vi.fn(() => (draw++ === 12 ? 0 : 0.999999));
    const map = generateCellularAutomataMap({ width: 7, height: 7, rng });

    // Le seul mur initial, au centre des 25 cases intérieures, est isolé :
    // la première étape de lissage doit donc le transformer en sol.
    expect(map.tiles[3][3]).toBe(TileType.FLOOR);
  });

  it('utilise réellement le rng fourni', () => {
    const rng = vi.fn(() => 0.999999);
    generateCellularAutomataMap({ width: 7, height: 7, rng });

    expect(rng).toHaveBeenCalled();
  });

  it('conserve quatre spawns grâce à la zone centrale de secours', () => {
    const map = generateCellularAutomataMap({ width: 7, height: 7, rng: () => 0 });

    expect(map.spawnPoints).toHaveLength(4);
    expect(new Set(map.spawnPoints.map(({ x, y }) => `${x},${y}`)).size).toBe(4);
  });
});

describe("generateMap({ difficulty: 'cellular' })", () => {
  it("renvoie l'automate tel quel, sans second passage de murs cassables", () => {
    for (const seed of [1, 42, 2026]) {
      const viaGenerateMap = generateMap({ width: 15, height: 13, difficulty: 'cellular', seed });
      const direct = generateCellularAutomataMap({
        width: 15,
        height: 13,
        rng: createRng(seed),
      });

      expect(viaGenerateMap).toEqual(direct);
    }
  });
});
