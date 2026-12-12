import { describe, it, expect, vi } from 'vitest';

// On garde le vrai comportement de createRng (mulberry32), on l'enveloppe
// juste dans un espion pour pouvoir vérifier avec quelle valeur il est
// appelé — sans ça, impossible de distinguer "la seed demandée est bien
// transmise" de "generateMap ignore la seed et utilise une valeur fixe en
// interne", puisque les deux donnent la même carte pour une seed donnée.
vi.mock('../rng', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../rng')>();
  return {
    ...actual,
    createRng: vi.fn(actual.createRng),
  };
});

// Même principe pour generateRandomMap : on garde le vrai algorithme comme
// comportement par défaut, mais on peut le faire échouer ponctuellement sur
// un appel précis pour vérifier que generateMap() retente réellement avec
// une nouvelle seed plutôt que de laisser remonter l'exception.
vi.mock('../algorithms/random', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../algorithms/random')>();
  return {
    ...actual,
    generateRandomMap: vi.fn(actual.generateRandomMap),
  };
});

import { generateMap, type Difficulty } from '../generateMap';
import { createRng } from '../rng';
import { generateRandomMap } from '../algorithms/random';
import { generateDfsMap } from '../algorithms/dfs';
import { isMapFullyAccessible } from '../grid';
import { TileType } from '../../../types/Map';
import { countCrates, countCycles, crateDensity, isFree, spawnHasEscape } from './mapMetrics';

/** Nombre de graines sur lesquelles les objectifs des labyrinthes sont vérifiés. */
const SEEDS = 200;
/** Densité moyenne de caisses de Prim 13x11 mesurée avant les boucles (9,91 caisses / 99 cases). */
const PRIM_DENSITY_BEFORE = 0.1;

describe('generateMap — difficulty "random"', () => {
  it('respecte les dimensions demandées et place 4 spawns accessibles', () => {
    const map = generateMap({ width: 15, height: 13, difficulty: 'random', seed: 42 });
    expect(map.width).toBe(15);
    expect(map.height).toBe(13);
    expect(map.spawnPoints).toHaveLength(4);
    expect(isMapFullyAccessible(map.tiles, map.spawnPoints)).toBe(true);
  });

  it('est déterministe : mêmes options + même seed → même carte', () => {
    const mapA = generateMap({ width: 15, height: 13, difficulty: 'random', seed: 42 });
    const mapB = generateMap({ width: 15, height: 13, difficulty: 'random', seed: 42 });
    expect(mapA.tiles).toEqual(mapB.tiles);
    expect(mapA.spawnPoints).toEqual(mapB.spawnPoints);
  });
});

describe('generateMap — respecte réellement la seed fournie', () => {
  // Contrairement au test de déterminisme ci-dessus (qui passerait même si
  // generateMap ignorait `seed` et utilisait toujours la même valeur fixe
  // en interne), ces tests vérifient directement la valeur transmise à
  // createRng plutôt que de comparer deux cartes générées — on ne suppose
  // jamais que deux seeds quelconques produiraient forcément des cartes
  // différentes, seulement que la seed demandée est bien celle utilisée.
  const mockedCreateRng = vi.mocked(createRng);

  it("transmet la seed demandée telle quelle à createRng, dès le premier essai", () => {
    mockedCreateRng.mockClear();

    generateMap({ width: 11, height: 9, difficulty: 'random', seed: 12345 });

    expect(mockedCreateRng).toHaveBeenCalledWith(12345);
  });

  it('deux seeds différentes produisent deux valeurs différentes transmises à createRng', () => {
    mockedCreateRng.mockClear();
    generateMap({ width: 11, height: 9, difficulty: 'random', seed: 1 });
    const firstArg = mockedCreateRng.mock.calls[0][0];

    mockedCreateRng.mockClear();
    generateMap({ width: 11, height: 9, difficulty: 'random', seed: 2 });
    const secondArg = mockedCreateRng.mock.calls[0][0];

    expect(firstArg).toBe(1);
    expect(secondArg).toBe(2);
  });
});

describe("generateMap — relance réellement après un échec de l'algorithme", () => {
  // Un algorithme peut lever une exception après avoir épuisé ses propres
  // tentatives internes (ex: generateRandomMap après ses 50 essais, voir
  // algorithms/random.ts). Ces tests vérifient que generateMap() ne se
  // contente pas de laisser remonter cette exception : il doit retenter
  // avec une seed différente, et ne renoncer qu'après MAX_RETRIES échecs.
  const mockedGenerateRandomMap = vi.mocked(generateRandomMap);

  it("retente avec une nouvelle seed après un premier échec, et renvoie la carte obtenue au deuxième essai", () => {
    mockedGenerateRandomMap.mockClear();
    // Un seul échec simulé : l'appel suivant retombe sur le vrai algorithme
    // (comportement par défaut du mock, voir vi.mock ci-dessus).
    mockedGenerateRandomMap.mockImplementationOnce(() => {
      throw new Error('échec simulé du premier essai');
    });

    const map = generateMap({ width: 15, height: 13, difficulty: 'random', seed: 42 });

    expect(mockedGenerateRandomMap).toHaveBeenCalledTimes(2);
    expect(map.spawnPoints).toHaveLength(4);
    expect(isMapFullyAccessible(map.tiles, map.spawnPoints)).toBe(true);
  });

  it("abandonne avec un message explicite après MAX_RETRIES échecs consécutifs de l'algorithme", () => {
    mockedGenerateRandomMap.mockClear();
    // 20 échecs simulés d'affilée = MAX_RETRIES dans generateMap.ts. Si la
    // reprise après exception était supprimée, la toute première exception
    // remonterait immédiatement et ce test échouerait sur le nombre d'appels.
    for (let i = 0; i < 20; i++) {
      mockedGenerateRandomMap.mockImplementationOnce(() => {
        throw new Error('échec simulé permanent');
      });
    }

    expect(() => generateMap({ width: 15, height: 13, difficulty: 'random', seed: 42 })).toThrow(
      /impossible de générer une carte/
    );
    expect(mockedGenerateRandomMap).toHaveBeenCalledTimes(20);
  });
});

describe('generateMap — difficulty "dfs" (Difficile)', () => {
  it('pose au moins 12 caisses sur chaque graine (aucune carte vide), spawns toujours reliés sans casser de caisse', () => {
    for (let seed = 1; seed <= SEEDS; seed++) {
      const map = generateMap({ width: 15, height: 13, difficulty: 'dfs', seed });
      expect(countCrates(map), `seed ${seed}`).toBeGreaterThanOrEqual(12);
      expect(map.spawnPoints).toHaveLength(4);
      expect(isMapFullyAccessible(map.tiles, map.spawnPoints), `seed ${seed}`).toBe(true);
    }
  });

  it('renvoie la carte du DFS telle quelle : le DFS pose ses propres caisses, pas le passage commun', () => {
    for (const seed of [1, 7, 42]) {
      const map = generateMap({ width: 15, height: 13, difficulty: 'dfs', seed });
      const maze = generateDfsMap({ width: 15, height: 13, rng: createRng(seed) });
      expect(map.tiles, `seed ${seed}`).toEqual(maze.tiles);
      expect(map.spawnPoints).toEqual(maze.spawnPoints);
    }
  });

  it('est déterministe : même seed, même carte', () => {
    expect(generateMap({ width: 15, height: 13, difficulty: 'dfs', seed: 7 })).toEqual(
      generateMap({ width: 15, height: 13, difficulty: 'dfs', seed: 7 }),
    );
  });
});

describe('generateMap — labyrinthes Moyen (Prim) et Difficile (DFS) plus ouverts', () => {
  const LEVELS = [
    { difficulty: 'prim', width: 13, height: 11 },
    { difficulty: 'dfs', width: 15, height: 13 },
  ] as const;

  for (const { difficulty, width, height } of LEVELS) {
    it(`${difficulty} ${width}x${height} : au moins 2 boucles, dont 2 sans casser de caisse, sur chaque graine`, () => {
      for (let seed = 1; seed <= SEEDS; seed++) {
        const map = generateMap({ width, height, difficulty, seed });
        expect(countCycles(map), `seed ${seed}`).toBeGreaterThanOrEqual(2);
        expect(countCycles(map, isFree), `seed ${seed}`).toBeGreaterThanOrEqual(2);
      }
    });

    it(`${difficulty} ${width}x${height} : chaque spawn garde 2 cases libres contiguës, bordure en WALL`, () => {
      for (let seed = 1; seed <= SEEDS; seed++) {
        const map = generateMap({ width, height, difficulty, seed });
        for (const spawn of map.spawnPoints) {
          expect(spawnHasEscape(map, spawn), `seed ${seed} spawn ${spawn.x},${spawn.y}`).toBe(true);
        }
        for (let x = 0; x < width; x++) {
          expect(map.tiles[0][x]).toBe(TileType.WALL);
          expect(map.tiles[height - 1][x]).toBe(TileType.WALL);
        }
        for (let y = 0; y < height; y++) {
          expect(map.tiles[y][0]).toBe(TileType.WALL);
          expect(map.tiles[y][width - 1]).toBe(TileType.WALL);
        }
      }
    });
  }

  it('densité moyenne de caisses : Difficile >= Moyen >= celle de Prim avant ce changement (0,10)', () => {
    const meanDensity = (difficulty: 'prim' | 'dfs', width: number, height: number): number => {
      let total = 0;
      for (let seed = 1; seed <= SEEDS; seed++) {
        total += crateDensity(generateMap({ width, height, difficulty, seed }));
      }
      return total / SEEDS;
    };
    const medium = meanDensity('prim', 13, 11);
    const hard = meanDensity('dfs', 15, 13);
    expect(medium).toBeGreaterThanOrEqual(PRIM_DENSITY_BEFORE);
    expect(hard).toBeGreaterThanOrEqual(medium);
  });
});

describe('generateMap — difficultés pas encore câblées', () => {
  it('échoue avec un message explicite plutôt que de générer une carte incorrecte', () => {
    // Le type Difficulty n'autorise que "random", "prim" et "dfs" (voir le
    // commentaire dans generateMap.ts) ; on force une valeur invalide pour
    // vérifier le filet de sécurité à l'exécution, utile si une valeur non
    // typée arrive quand même jusqu'ici (JSON, appelant JS, etc.).
    const notYetWired = 'easy' as unknown as Difficulty;
    expect(() => generateMap({ width: 10, height: 10, difficulty: notYetWired, seed: 1 })).toThrow(
      /non reconnue ou pas encore branchée/
    );
  });
});
