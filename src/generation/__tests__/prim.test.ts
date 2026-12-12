import { describe, expect, it } from 'vitest';
import { TileType, type GameMap } from '../../../types/Map';
import type { Position } from '../../../types/Position';
import { generatePrimMap } from '../algorithms/prim';
import { generateMap } from '../generateMap';
import { isMapFullyAccessible } from '../grid';
import { createRng } from '../rng';
import { testAlgorithmContract } from './testAlgorithmContract';
import { countCycles, isFree, spawnHasEscape } from './mapMetrics';

// Contrat commun des algorithmes Maps : dimensions, 4 spawns accessibles, bordure, déterminisme.
testAlgorithmContract('prim', generatePrimMap);

// ---------------------------------------------------------------------------
// Tests propres à Prim (ce que le harnais commun ne vérifie pas).
// ---------------------------------------------------------------------------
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

describe('generatePrimMap : propre à Prim', () => {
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

  it('garde toutes les cellules reliées pour toutes les tailles de 5 à 20', () => {
    // L'arbre creusé n'est jamais rebouché : boucles et zones ouvertes ne font qu'ajouter du sol.
    for (let width = 5; width <= 20; width++) {
      for (let height = 5; height <= 20; height++) {
        for (const rng of [createRng(0), createRng(42), () => 0, () => 0.999999]) {
          const map = generatePrimMap({ width, height, rng });
          const cells = walkableCells(map);
          const mazeCells = Math.floor((width - 1) / 2) * Math.floor((height - 1) / 2);
          expect(cells.length).toBeGreaterThanOrEqual(2 * mazeCells - 1);
          expect(isMapFullyAccessible(map.tiles, cells)).toBe(true);
          expect(countWalkableEdges(map)).toBeGreaterThanOrEqual(cells.length - 1);
          for (const spawn of map.spawnPoints) {
            expect(spawn.x % 2).toBe(1);
            expect(spawn.y % 2).toBe(1);
            expect(spawnHasEscape(map, spawn)).toBe(true);
          }
        }
      }
    }
  });

  it('ouvre des boucles et une zone 2x2 sur le 13x11 du niveau Moyen, pour chaque graine', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const map = generatePrimMap({ width: 13, height: 11, rng: createRng(seed) });
      expect(countCycles(map, isFree), `seed ${seed}`).toBeGreaterThanOrEqual(2);
      expect(hasOpenSquare(map), `seed ${seed}`).toBe(true);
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

  it('ne rend jamais un pilier (coordonnées paires) cassable, et en ouvre au plus un par zone ouverte', () => {
    for (const rng of [() => 0, () => 0.999999, createRng(5)]) {
      const map = generatePrimMap({ width: 13, height: 11, rng });
      let opened = 0;
      for (let y = 0; y < map.height; y += 2) {
        for (let x = 0; x < map.width; x += 2) {
          expect(map.tiles[y][x]).not.toBe(TileType.WALL_DESTRUCTIBLE);
          if (map.tiles[y][x] !== TileType.WALL) opened++;
        }
      }
      // 13x11 = 30 cellules : une seule zone ouverte.
      expect(opened).toBeLessThanOrEqual(1);
    }
  });

  it('fonctionne sans rng fourni (createRng par défaut)', () => {
    const map = generatePrimMap({ width: 11, height: 11 });
    expect(map.spawnPoints).toHaveLength(4);
    expect(isMapFullyAccessible(map.tiles, map.spawnPoints)).toBe(true);
  });
});

describe("generateMap({ difficulty: 'prim' })", () => {
  it('renvoie la carte de Prim telle quelle, sans murs cassables ajoutés par le passage commun', () => {
    for (const seed of [1, 42, 2026]) {
      const viaGenerateMap = generateMap({ width: 13, height: 11, difficulty: 'prim', seed });
      // Premier essai de generateMap : rng créé avec la seed demandée.
      const direct = generatePrimMap({ width: 13, height: 11, rng: createRng(seed) });
      expect(viaGenerateMap.tiles).toEqual(direct.tiles);
      expect(viaGenerateMap.spawnPoints).toEqual(direct.spawnPoints);
    }
  });
});

// Cartes 7 x 7 attendues (# mur, D mur cassable, . sol, S spawn).
const EXPECTED_RNG_0 = [
  '#######',
  '#S...S#',
  '#.###D#',
  '#.....#',
  '#.#D#D#',
  '#S...S#',
  '#######',
];
const EXPECTED_RNG_1 = [
  '#######',
  '#SD.DS#',
  '#.#.#.#',
  '#.D.#.#',
  '#.#.#.#',
  '#S...S#',
  '#######',
];

/** Vrai si un bloc 2x2 de la carte est entièrement praticable. */
function hasOpenSquare(map: GameMap): boolean {
  for (let y = 1; y < map.height - 2; y++) {
    for (let x = 1; x < map.width - 2; x++) {
      if (
        isWalkable(map, { x, y }) &&
        isWalkable(map, { x: x + 1, y }) &&
        isWalkable(map, { x, y: y + 1 }) &&
        isWalkable(map, { x: x + 1, y: y + 1 })
      ) {
        return true;
      }
    }
  }
  return false;
}
