import { TileType } from "../../types/Map";
import {
  createEmptyGrid,
  findSpawnPoints,
  getTile,
  isInBounds,
  setTile,
} from "../../src/generation/grid";

describe("Grid", () => {
  it("should create an empty grid with the right dimensions", () => {
    const grid = createEmptyGrid(15, 13);
    expect(grid.length).toBe(13);
    expect(grid[0].length).toBe(15);
    expect(
      grid.every((row) => row.every((tile) => tile === TileType.FLOOR)),
    ).toBe(true);
  });

  it("should write and read tiles correctly", () => {
    const grid = createEmptyGrid(5, 5);
    setTile(grid, { x: 0, y: 0 }, TileType.WALL);
    expect(getTile(grid, { x: 0, y: 0 })).toBe(TileType.WALL);
    expect(getTile(grid, { x: 1, y: 1 })).toBe(TileType.FLOOR);
  });

  it("should check bounds and find spawn points", () => {
    const grid = createEmptyGrid(5, 5);
    expect(isInBounds({ x: 0, y: 0 }, 5, 5)).toBe(true);
    expect(isInBounds({ x: 5, y: 0 }, 5, 5)).toBe(false);
    setTile(grid, { x: 2, y: 2 }, TileType.SPAWN);
    expect(findSpawnPoints(grid)).toEqual([{ x: 2, y: 2 }]);
  });
});
