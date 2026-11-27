import { describe, expect, it } from 'vitest';
import { TileType, type GameMap } from '../../../types/Map';
import type { Position } from '../../../types/Position';
import { generatePrimMap } from '../algorithms/prim';
import { createRng } from '../rng';

function isWalkable(map: GameMap, { x, y }: Position): boolean {
  const tile = map.tiles[y]?.[x];
  return tile === TileType.FLOOR || tile === TileType.SPAWN;
}

function walkableCells(map: GameMap): Position[] {
  const cells: Position[] = [];
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      if (isWalkable(map, { x, y })) cells.push({ x, y });
    }
  }
  return cells;
}

/** Vrai si toutes les positions données se rejoignent en marchant (parcours en largeur). */
function isMapFullyAccessible(tiles: GameMap['tiles'], targets: Position[]): boolean {
  if (targets.length === 0) return true;
  const map = { tiles } as GameMap;
  const seen = new Set<string>([`${targets[0].x},${targets[0].y}`]);
  const queue: Position[] = [targets[0]];
  while (queue.length > 0) {
    const { x, y } = queue.shift() as Position;
    for (const next of [{ x: x + 1, y }, { x: x - 1, y }, { x, y: y + 1 }, { x, y: y - 1 }]) {
      const id = `${next.x},${next.y}`;
      if (!seen.has(id) && isWalkable(map, next)) {
        seen.add(id);
        queue.push(next);
      }
    }
  }
  return targets.every(({ x, y }) => seen.has(`${x},${y}`));
}

/** Nombre de passages entre deux cases praticables voisines (chaque passage compté une fois). */
function countWalkableEdges(map: GameMap): number {
  let edges = 0;
  for (const { x, y } of walkableCells(map)) {
    if (isWalkable(map, { x: x + 1, y })) edges++;
    if (isWalkable(map, { x, y: y + 1 })) edges++;
  }
  return edges;
}

/** Carte en texte, une ligne par rangée : # mur, D mur cassable, . sol, S spawn. */
function draw(map: GameMap): string[] {
  const symbol: Record<string, string> = {
    [TileType.WALL]: '#',
    [TileType.WALL_DESTRUCTIBLE]: 'D',
    [TileType.FLOOR]: '.',
    [TileType.SPAWN]: 'S',
  };
  return map.tiles.map((row) => row.map((tile) => symbol[tile]).join(''));
}

describe('generatePrimMap', () => {
  it.each([[11, 9], [16, 14]])('respecte les dimensions, place 4 spawns accessibles (%s x %s)', (width, height) => {
    const map = generatePrimMap({ width, height, rng: createRng(1) });
    expect(map.width).toBe(width);
    expect(map.height).toBe(height);
    expect(map.tiles).toHaveLength(height);
    expect(map.tiles.every((row) => row.length === width)).toBe(true);
    expect(map.spawnPoints).toHaveLength(4);
    expect(isMapFullyAccessible(map.tiles, map.spawnPoints)).toBe(true);
  });

  it('est déterministe : même rng → même carte', () => {
    const a = generatePrimMap({ width: 15, height: 13, rng: createRng(123) });
    const b = generatePrimMap({ width: 15, height: 13, rng: createRng(123) });
    expect(a).toEqual(b);
  });

  it.each([[4, 5], [5, 4], [0, 5], [-1, 5], [5.5, 7], [7, 5.5], [NaN, 5], [5, Infinity]])(
    'refuse les dimensions invalides %s x %s',
    (width, height) => {
      expect(() => generatePrimMap({ width, height })).toThrow(RangeError);
    },
  );

  it('garde une bordure de WALL, en dimensions paires comme impaires', () => {
    for (const [width, height] of [[5, 5], [6, 6], [15, 13], [12, 7]]) {
      const map = generatePrimMap({ width, height, rng: createRng(7) });
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          if (x === 0 || y === 0 || x === width - 1 || y === height - 1) {
            expect(map.tiles[y][x]).toBe(TileType.WALL);
          }
        }
      }
    }
  });

  it('utilise bien le rng fourni : cartes attendues pour deux tirages fixés', () => {
    // Avec rng() toujours à 0 puis toujours proche de 1, le tirage est connu
    // d'avance : un code qui ignorerait le rng ne retrouverait pas les deux cartes.
    expect(draw(generatePrimMap({ width: 7, height: 7, rng: () => 0 }))).toEqual(EXPECTED_RNG_0);
    expect(draw(generatePrimMap({ width: 7, height: 7, rng: () => 0.999999 }))).toEqual(EXPECTED_RNG_1);
  });

  it('place 4 spawns distincts, aux coins des cellules', () => {
    for (const [width, height] of [[5, 5], [6, 6], [7, 5], [16, 14]]) {
      const map = generatePrimMap({ width, height, rng: createRng(3) });
      const keys = new Set(map.spawnPoints.map(({ x, y }) => `${x},${y}`));
      expect(keys.size).toBe(4);
    }
  });

  it('produit un labyrinthe parfait (relié, sans boucle) pour toutes les tailles de 5 à 20', () => {
    for (let width = 5; width <= 20; width++) {
      for (let height = 5; height <= 20; height++) {
        for (const rng of [createRng(0), createRng(42), () => 0, () => 0.999999]) {
          const map = generatePrimMap({ width, height, rng });
          const cells = walkableCells(map);
          const mazeCells = Math.floor((width - 1) / 2) * Math.floor((height - 1) / 2);
          // Toutes les cellules + un passage de moins que de cellules.
          expect(cells).toHaveLength(2 * mazeCells - 1);
          // Toutes les cases praticables se rejoignent, et E = V - 1 : c'est un arbre, sans boucle.
          expect(isMapFullyAccessible(map.tiles, cells)).toBe(true);
          expect(countWalkableEdges(map)).toBe(cells.length - 1);
          for (const spawn of map.spawnPoints) {
            expect(spawn.x % 2).toBe(1);
            expect(spawn.y % 2).toBe(1);
          }
        }
      }
    }
  });

  it('place des murs cassables uniquement entre deux passages', () => {
    const map = generatePrimMap({ width: 15, height: 13, rng: createRng(2026) });
    expect(map.tiles.flat().filter((tile) => tile === TileType.WALL_DESTRUCTIBLE).length).toBeGreaterThan(0);
    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        if (map.tiles[y][x] !== TileType.WALL_DESTRUCTIBLE) continue;
        const horizontal = x % 2 === 0;
        expect(horizontal ? y % 2 : x % 2).toBe(1);
        const before = horizontal ? { x: x - 1, y } : { x, y: y - 1 };
        const after = horizontal ? { x: x + 1, y } : { x, y: y + 1 };
        expect(isWalkable(map, before)).toBe(true);
        expect(isWalkable(map, after)).toBe(true);
      }
    }
  });

  it('garde les piliers (coordonnées paires) indestructibles', () => {
    const map = generatePrimMap({ width: 11, height: 11, rng: () => 0 });
    for (let y = 0; y < map.height; y += 2) {
      for (let x = 0; x < map.width; x += 2) {
        expect(map.tiles[y][x]).toBe(TileType.WALL);
      }
    }
  });

  it('fonctionne sans rng fourni (createRng par défaut)', () => {
    const map = generatePrimMap({ width: 11, height: 11 });
    expect(map.spawnPoints).toHaveLength(4);
    expect(isMapFullyAccessible(map.tiles, map.spawnPoints)).toBe(true);
  });
});

// Cartes 7 x 7 attendues (# mur, D mur cassable, . sol, S spawn).
const EXPECTED_RNG_0 = [
  '#######',
  '#S...S#',
  '#.#D#D#',
  '#.....#',
  '#.#D#D#',
  '#S...S#',
  '#######',
];
const EXPECTED_RNG_1 = [
  '#######',
  '#S#.#S#',
  '#.#.#.#',
  '#.#.#.#',
  '#.#.#.#',
  '#S...S#',
  '#######',
];
