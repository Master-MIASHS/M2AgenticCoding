import { TileType } from '../../types/Map';
import {
  cloneGrid,
  createEmptyMap,
  findSpawnPoints,
  getTile,
  isInBounds,
  setTile,
} from '../../src/generation/grid';

describe('Grid', () => {
  it('should create grid correctly', () => {
    const map = createEmptyMap(15, 13);
    expect(map.width).toBe(15);
    expect(map.height).toBe(13);
    expect(map.tiles.length).toBe(13);
    expect(map.tiles[0].length).toBe(15);
    expect(map.tiles[0][0]).toBe(TileType.FLOOR);
  });

  it('should check bounds correctly', () => {
    expect(isInBounds({ x: 0, y: 0 }, 15, 13)).toBe(true);
    expect(isInBounds({ x: 14, y: 12 }, 15, 13)).toBe(true);
    expect(isInBounds({ x: 15, y: 0 }, 15, 13)).toBe(false);
    expect(isInBounds({ x: 0, y: -1 }, 15, 13)).toBe(false);
  });

  it('should get and set tile correctly', () => {
    const tiles = createEmptyMap(15, 13).tiles;
    expect(getTile(tiles, { x: 0, y: 0 })).toBe(TileType.FLOOR);
    setTile(tiles, { x: 0, y: 0 }, TileType.WALL);
    expect(getTile(tiles, { x: 0, y: 0 })).toBe(TileType.WALL);
    expect(getTile(tiles, { x: -1, y: 0 })).toBeUndefined();
  });

  it('should find spawn points correctly', () => {
    const tiles = createEmptyMap(5, 5).tiles;
    setTile(tiles, { x: 1, y: 1 }, TileType.SPAWN);
    setTile(tiles, { x: 3, y: 2 }, TileType.SPAWN);
    expect(findSpawnPoints(tiles)).toEqual([
      { x: 1, y: 1 },
      { x: 3, y: 2 },
    ]);
  });

  it('should clone grid correctly', () => {
    const tiles = createEmptyMap(3, 3).tiles;
    const copy = cloneGrid(tiles);
    setTile(copy, { x: 0, y: 0 }, TileType.WALL);
    expect(tiles[0][0]).toBe(TileType.FLOOR);
    expect(copy[0][0]).toBe(TileType.WALL);
  });
});
