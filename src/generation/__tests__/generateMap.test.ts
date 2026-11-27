import { describe, it, expect } from 'vitest';
import { TileType } from '../../../types/Map';
import { generateMap } from '../generateMap';

/** Compte les cases d'un type donné dans la grille. */
function count(tiles: TileType[][], type: TileType): number {
  let n = 0;
  for (const row of tiles) for (const cell of row) if (cell === type) n++;
  return n;
}

/** Vérifie que le périmètre est entièrement en WALL. */
function hasWallPerimeter(tiles: TileType[][]): boolean {
  const h = tiles.length;
  const w = tiles[0]?.length ?? 0;
  for (let x = 0; x < w; x++) {
    if (tiles[0][x] !== TileType.WALL) return false;
    if (tiles[h - 1][x] !== TileType.WALL) return false;
  }
  for (let y = 0; y < h; y++) {
    if (tiles[y][0] !== TileType.WALL) return false;
    if (tiles[y][w - 1] !== TileType.WALL) return false;
  }
  return true;
}

describe("generateMap (labyrinthe DFS)", () => {
  it("niveau Facile (11×9) : périmètre WALL, labyrinthe à l'intérieur, 4 spawns", () => {
    const map = generateMap({ width: 11, height: 9, difficulty: 'Facile' });

    expect(map.width).toBe(11);
    expect(map.height).toBe(9);
    expect(hasWallPerimeter(map.tiles)).toBe(true);
    expect(count(map.tiles, TileType.WALL_DESTRUCTIBLE)).toBeGreaterThan(5);
    expect(count(map.tiles, TileType.FLOOR)).toBeGreaterThan(5);
    expect(map.spawnPoints).toHaveLength(4);
  });

  it("niveau Moyen (13×11) : périmètre WALL, labyrinche à l'intérieur, 4 spawns", () => {
    const map = generateMap({ width: 13, height: 11, difficulty: 'Moyen' });

    expect(hasWallPerimeter(map.tiles)).toBe(true);
    expect(count(map.tiles, TileType.WALL_DESTRUCTIBLE)).toBeGreaterThan(10);
    expect(count(map.tiles, TileType.FLOOR)).toBeGreaterThan(10);
    expect(map.spawnPoints).toHaveLength(4);
  });

  it("meme difficulty → meme carte (seed fixe par niveau)", () => {
    const a = generateMap({ width: 11, height: 9, difficulty: 'Facile' });
    const b = generateMap({ width: 11, height: 9, difficulty: 'Facile' });
    expect(a.tiles).toEqual(b.tiles);
  });

  it("Facile et Moyen produisent des cartes différentes", () => {
    const a = generateMap({ width: 11, height: 9, difficulty: 'Facile' });
    const b = generateMap({ width: 13, height: 11, difficulty: 'Moyen' });
    expect(a.tiles).not.toEqual(b.tiles);
  });

  it("seed explicite : même seed → même carte, seed différente → carte différente", () => {
    const a = generateMap({ width: 11, height: 9, seed: 42 });
    const b = generateMap({ width: 11, height: 9, seed: 42 });
    const c = generateMap({ width: 11, height: 9, seed: 99 });
    expect(a.tiles).toEqual(b.tiles);
    expect(a.tiles).not.toEqual(c.tiles);
  });

  it("les 4 spawns sont sur des cases SPAWN et accessibles (case adjacente non-mur)", () => {
    const map = generateMap({ width: 11, height: 9, difficulty: 'Facile' });
    for (const pos of map.spawnPoints) {
      expect(map.tiles[pos.y][pos.x]).toBe(TileType.SPAWN);
      // Au moins une case adjacente doit être traversable (FLOOR, SPAWN ou WALL_DESTRUCTIBLE).
      const adjacents = [
        map.tiles[pos.y - 1]?.[pos.x],
        map.tiles[pos.y + 1]?.[pos.x],
        map.tiles[pos.y]?.[pos.x - 1],
        map.tiles[pos.y]?.[pos.x + 1],
      ].filter((t) => t !== undefined);
      const hasOpenAdjacent = adjacents.some(
        (t) => t === TileType.FLOOR || t === TileType.SPAWN || t === TileType.WALL_DESTRUCTIBLE,
      );
      expect(hasOpenAdjacent).toBe(true);
    }
  });
});
