import type { Position } from '../../types/Position';

/** Shared geometry for odd-cell mazes (DFS and Prim), including even-sized grids. */
export const MIN_MAZE_SIZE = 5;
export const MAZE_DIRECTIONS: readonly Position[] = [
  { x: 2, y: 0 }, { x: -2, y: 0 }, { x: 0, y: 2 }, { x: 0, y: -2 },
];

export function assertMazeDimensions(width: number, height: number): void {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < MIN_MAZE_SIZE || height < MIN_MAZE_SIZE) {
    throw new RangeError(`Maze maps require integer dimensions >= ${MIN_MAZE_SIZE}`);
  }
}

export function cellKey({ x, y }: Position): string {
  return `${x},${y}`;
}

/** Four distinct corners of the carved cell network; dimensions must be validated first. */
export function mazeCornerSpawns(width: number, height: number): Position[] {
  const farX = width % 2 === 0 ? width - 3 : width - 2;
  const farY = height % 2 === 0 ? height - 3 : height - 2;
  return [{ x: 1, y: 1 }, { x: farX, y: 1 }, { x: 1, y: farY }, { x: farX, y: farY }];
}
