import { describe, it, expect } from 'vitest';
import { TileType, type Tile } from '../../../types/Map';
import type { Position } from '../../../types/Position';
import { createRng } from '../rng';
import {
  scatterDestructibleWalls,
  isMapFullyAccessible,
  reachableCells,
  createEmptyGrid,
  addBorderWalls,
} from '../grid';

function makeGrid(rows: string[]): Tile[][] {
  const symbolToTile: Record<string, Tile> = {
    '.': TileType.FLOOR,
    '#': TileType.WALL,
    S: TileType.SPAWN,
  };
  return rows.map((row) => row.split('').map((ch) => symbolToTile[ch]));
}

describe('isMapFullyAccessible', () => {
  it('renvoie true si tous les spawns sont reliés par du FLOOR/SPAWN', () => {
    const tiles = makeGrid(['#####', '#S.S#', '#####']);
    const spawnPoints: Position[] = [
      { x: 1, y: 1 },
      { x: 3, y: 1 },
    ];

    expect(isMapFullyAccessible(tiles, spawnPoints)).toBe(true);
  });

  it('renvoie false si un spawn est isolé — aucun chemin de FLOOR/SPAWN ne le relie aux autres', () => {
    // Deux spawns reliés entre eux sur la première rangée, un troisième
    // spawn totalement enfermé derrière un mur plein sur sa propre rangée.
    // Avant le test de non-régression ajouté ici, une isMapFullyAccessible
    // qui renverrait toujours true passait quand même tous les tests
    // existants : ce cas précis n'était jamais exercé.
    const tiles = makeGrid(['#######', '#S...S#', '#######', '#..S..#', '#######']);
    const spawnPoints: Position[] = [
      { x: 1, y: 1 },
      { x: 5, y: 1 },
      { x: 3, y: 3 },
    ];

    expect(isMapFullyAccessible(tiles, spawnPoints)).toBe(false);
  });
});

describe('reachableCells', () => {
  it("renvoie les cases FLOOR/SPAWN atteignables, dans l'ordre de parcours", () => {
    const tiles = makeGrid(['###', '#S.', '###']);
    // Départs sur le spawn (1,1) : lui-même, puis (2,1) par la droite.
    expect(reachableCells(tiles, [{ x: 1, y: 1 }])).toEqual([
      { x: 1, y: 1 },
      { x: 2, y: 1 },
    ]);
  });

  it("s'arrête sur les murs durs et mous", () => {
    // Le WALL_DESTRUCTIBLE est posé à la main : il bloque le parcours, et la
    // case libre derrière (3,1) n'est pas atteignable depuis (1,1).
    const tiles = makeGrid(['#####', '#.#..', '#####']);
    tiles[1][2] = TileType.WALL_DESTRUCTIBLE;
    expect(reachableCells(tiles, [{ x: 1, y: 1 }])).toEqual([{ x: 1, y: 1 }]);
  });

  it('ignore un point de départ posé sur un mur ou hors carte', () => {
    const tiles = makeGrid(['###', '#S#', '###']);
    expect(reachableCells(tiles, [{ x: 0, y: 0 }, { x: 5, y: 5 }, { x: 1, y: 1 }])).toEqual([
      { x: 1, y: 1 },
    ]);
  });

  it("rejette sans exception un départ aux coordonnées non entières", () => {
    const tiles = makeGrid(['###', '#S.', '###']);
    // y non entier : `visited[y]` serait undefined et `visited[y][x]` leverait
    // une TypeError avant la correction (l'ancienne implémentation en ligne
    // de isMapFullyAccessible rejetait ce cas silencieusement).
    const starts = [{ x: 1.5, y: 1 }, { x: 1, y: 1.5 }, { x: 1, y: 1 }];
    expect(() => reachableCells(tiles, starts)).not.toThrow();
    expect(reachableCells(tiles, starts)).toEqual([
      { x: 1, y: 1 },
      { x: 2, y: 1 },
    ]);
  });

  it('part de tous les points de départ passés', () => {
    const tiles = makeGrid(['#####', '#S.S#', '#####']);
    // BFS : (1,1) puis (3,1) (départs), puis (2,1) découvert depuis (1,1).
    expect(reachableCells(tiles, [{ x: 1, y: 1 }, { x: 3, y: 1 }])).toEqual([
      { x: 1, y: 1 },
      { x: 3, y: 1 },
      { x: 2, y: 1 },
    ]);
  });
});

describe('addBorderWalls', () => {
  it("transforme tout le pourtour en WALL et ne touche pas l'intérieur", () => {
    const width = 6;
    const height = 5;
    const tiles = createEmptyGrid(width, height);

    addBorderWalls(tiles, width, height);

    for (let x = 0; x < width; x++) {
      expect(tiles[0][x]).toBe(TileType.WALL);
      expect(tiles[height - 1][x]).toBe(TileType.WALL);
    }
    for (let y = 0; y < height; y++) {
      expect(tiles[y][0]).toBe(TileType.WALL);
      expect(tiles[y][width - 1]).toBe(TileType.WALL);
    }
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        expect(tiles[y][x]).toBe(TileType.FLOOR);
      }
    }
  });
});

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
    // les deux spawns. Un ratio élevé pourrait placer un mur cassable sur ce
    // chemin et invalider toute la carte. Avec la vérification case par
    // case, ce mur est posé puis immédiatement retiré s'il coupe le chemin.
    const tiles = makeGrid(['#######', '#S....#', '#####.#', '#####.#', '#....S#', '#######']);
    const spawnPoints: Position[] = [
      { x: 1, y: 1 },
      { x: 5, y: 4 },
    ];

    scatterDestructibleWalls(tiles, 7, 6, spawnPoints, createRng(3), 1);

    expect(isMapFullyAccessible(tiles, spawnPoints)).toBe(true);
  });
});
