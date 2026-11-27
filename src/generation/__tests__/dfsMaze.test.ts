import { describe, it, expect } from 'vitest';
import { TileType, type Tile } from '../../../types/Map';
import { createRng } from '../rng';
import { generateDfsMaze } from '../algorithms/dfsMaze';

/** Crée une grille FLOOR de width × height. */
function floorGrid(w: number, h: number): Tile[][] {
  return Array.from({ length: h }, () => new Array<Tile>(w).fill(TileType.FLOOR));
}

/** Compte les cases d'un type donné. */
function count(tiles: Tile[][], type: Tile): number {
  let n = 0;
  for (const row of tiles) for (const cell of row) if (cell === type) n++;
  return n;
}

/**
 * Vérifie la connexité : toutes les cases non-mur (FLOOR ou SPAWN)
 * sont atteignables depuis la case (1,1) par un BFS 4-directionnel.
 */
function isFullyConnected(tiles: Tile[][], start: { x: number; y: number }): boolean {
  const h = tiles.length;
  const w = tiles[0]?.length ?? 0;
  const visited = new Set<string>();
  const queue: Array<{ x: number; y: number }> = [start];
  visited.add(`${start.x},${start.y}`);

  while (queue.length > 0) {
    const { x, y } = queue.shift()!;
    for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]] as const) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
      const key = `${nx},${ny}`;
      if (visited.has(key)) continue;
      if (tiles[ny][nx] === TileType.WALL_DESTRUCTIBLE) continue;
      visited.add(key);
      queue.push({ x: nx, y: ny });
    }
  }

  // Toutes les cases non-mur doivent être dans visited.
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (tiles[y][x] !== TileType.WALL_DESTRUCTIBLE) {
        if (!visited.has(`${x},${y}`)) return false;
      }
    }
  }
  return true;
}

describe("generateDfsMaze", () => {
  it("remplit la grille de WALL_DESTRUCTIBLE puis creuse des couloirs FLOOR", () => {
    const tiles = floorGrid(11, 9);
    generateDfsMaze(tiles, 11, 9, createRng(42));

    const walls = count(tiles, TileType.WALL_DESTRUCTIBLE);
    const floors = count(tiles, TileType.FLOOR);
    expect(walls).toBeGreaterThan(0);
    expect(floors).toBeGreaterThan(0);
    // Le labyrinthe doit avoir plus de murs que de couloirs (sinon ce n'est pas un labyrinthe).
    expect(walls).toBeGreaterThan(floors / 2);
  });

  it("produit une grille pleinement connexe (BFS depuis (1,1) atteint tout)", () => {
    const tiles = floorGrid(13, 11);
    generateDfsMaze(tiles, 13, 11, createRng(7));
    expect(isFullyConnected(tiles, { x: 1, y: 1 })).toBe(true);
  });

  it("meme seed → meme labyrinthe", () => {
    const a = floorGrid(11, 9);
    const b = floorGrid(11, 9);
    generateDfsMaze(a, 11, 9, createRng(123));
    generateDfsMaze(b, 11, 9, createRng(123));
    expect(a).toEqual(b);
  });

  it("seeds différentes → labyrinthes différents (probabiliste, seed 1 vs 999)", () => {
    const a = floorGrid(15, 13);
    const b = floorGrid(15, 13);
    generateDfsMaze(a, 15, 13, createRng(1));
    generateDfsMaze(b, 15, 13, createRng(999));
    expect(a).not.toEqual(b);
  });

  it("grille 11×9 (niveau Facile) : couloirs + murs, connexe", () => {
    const tiles = floorGrid(11, 9);
    generateDfsMaze(tiles, 11, 9, createRng(1));
    expect(count(tiles, TileType.FLOOR)).toBeGreaterThan(10);
    expect(count(tiles, TileType.WALL_DESTRUCTIBLE)).toBeGreaterThan(10);
    expect(isFullyConnected(tiles, { x: 1, y: 1 })).toBe(true);
  });

  it("grille 13×11 (niveau Moyen) : couloirs + murs, connexe", () => {
    const tiles = floorGrid(13, 11);
    generateDfsMaze(tiles, 13, 11, createRng(2));
    expect(count(tiles, TileType.FLOOR)).toBeGreaterThan(15);
    expect(count(tiles, TileType.WALL_DESTRUCTIBLE)).toBeGreaterThan(15);
    expect(isFullyConnected(tiles, { x: 1, y: 1 })).toBe(true);
  });
});
