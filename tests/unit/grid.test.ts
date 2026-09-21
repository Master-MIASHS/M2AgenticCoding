import { Grid, createGrid, isWalkable, getTile } from '../../src/core/grid';

describe('Grid', () => {
  it('should create grid correctly', () => {
    const grid = createGrid(15, 13);
    expect(grid.width).toBe(15);
    expect(grid.height).toBe(13);
    expect(grid.tiles.length).toBe(13);
    expect(grid.tiles[0].length).toBe(15);
  });

  it('should check walkable tiles correctly', () => {
    const grid = createGrid(15, 13);
    grid.tiles[0][0] = 'wall';
    grid.tiles[1][1] = 'empty';
    expect(isWalkable(grid, { x: 0, y: 0 })).toBe(false);
    expect(isWalkable(grid, { x: 1, y: 1 })).toBe(true);
  });

  it('should get tile correctly', () => {
    const grid = createGrid(15, 13);
    grid.tiles[0][0] = 'wall';
    expect(getTile(grid, { x: 0, y: 0 })).toBe('wall');
  });
});