import { describe, it, expect } from 'vitest';
import { TileType, type Tile } from '../../../types/Map';
import type { Position } from '../../../types/Position';
import { createRng } from '../rng';
import { scatterDestructibleWalls, isMapFullyAccessible } from '../grid';

function makeGrid(rows: string[]): Tile[][] {
  const symbolToTile: Record<string, Tile> = {
    '.': TileType.FLOOR,
    '#': TileType.WALL,
    S: TileType.SPAWN,
  };
  return rows.map((row) => row.split('').map((ch) => symbolToTile[ch]));
}

describe('scatterDestructibleWalls', () => {
  const openRoom = (): Tile[][] => makeGrid(['#####', '#S..#', '#...#', '#..S#', '#####']);
  const openRoomSpawns: Position[] = [
    { x: 1, y: 1 },
    { x: 3, y: 3 },
  ];

  it("ne touche jamais une case qui n'est pas FLOOR (un vrai mur reste un vrai mur)", () => {
    const tiles = makeGrid(['#####', '#S.S#', '#####', '#S.S#', '#####']);
    const spawnPoints: Position[] = [
      { x: 1, y: 1 },
      { x: 3, y: 1 },
      { x: 1, y: 3 },
      { x: 3, y: 3 },
    ];

    scatterDestructibleWalls(tiles, 5, 5, spawnPoints, createRng(1), 1);

    expect(tiles[2]).toEqual(Array(5).fill(TileType.WALL));
  });

  it('ne touche jamais une position de spawn', () => {
    const tiles = openRoom();

    scatterDestructibleWalls(tiles, 5, 5, openRoomSpawns, createRng(1), 1);

    expect(tiles[1][1]).toBe(TileType.SPAWN);
    expect(tiles[3][3]).toBe(TileType.SPAWN);
  });

  it('avec un ratio de 0, ne change rien', () => {
    const tiles = openRoom();

    scatterDestructibleWalls(tiles, 5, 5, openRoomSpawns, createRng(1), 0);

    expect(tiles).toEqual(openRoom());
  });

  it('dans une pièce ouverte, convertit du sol en murs cassables tout en gardant les spawns reliés', () => {
    const tiles = openRoom();

    scatterDestructibleWalls(tiles, 5, 5, openRoomSpawns, createRng(1), 1);

    const convertedCount = tiles.flat().filter((t) => t === TileType.WALL_DESTRUCTIBLE).length;
    expect(convertedCount).toBeGreaterThan(0);
    expect(isMapFullyAccessible(tiles, openRoomSpawns)).toBe(true);
  });

  it("dans un couloir d'une seule case de large (comme Prim ou un DFS), ne coupe jamais le seul chemin entre deux spawns", () => {
    // Un vrai labyrinthe : un unique chemin en L, une case de large, entre
    // les deux spawns. Avant le correctif, un ratio élevé pouvait placer un
    // mur cassable sur ce chemin et invalider toute la carte (signalé par
    // Omia). Avec la vérification case par case, ce mur est posé puis
    // immédiatement retiré s'il coupe le chemin.
    const tiles = makeGrid(['#######', '#S....#', '#####.#', '#####.#', '#....S#', '#######']);
    const spawnPoints: Position[] = [
      { x: 1, y: 1 },
      { x: 5, y: 4 },
    ];

    scatterDestructibleWalls(tiles, 7, 6, spawnPoints, createRng(3), 1);

    expect(isMapFullyAccessible(tiles, spawnPoints)).toBe(true);
  });
});
