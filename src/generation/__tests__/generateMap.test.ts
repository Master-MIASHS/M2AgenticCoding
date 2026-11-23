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

import { generateMap, type Difficulty } from '../generateMap';
import { createRng } from '../rng';
import { isMapFullyAccessible } from '../grid';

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

describe('generateMap — difficultés pas encore câblées', () => {
  it('échoue avec un message explicite plutôt que de générer une carte incorrecte', () => {
    // Le type Difficulty n'autorise que "random" aujourd'hui (voir le
    // commentaire dans generateMap.ts) ; on force une valeur invalide pour
    // vérifier le filet de sécurité à l'exécution, utile si une valeur non
    // typée arrive quand même jusqu'ici (JSON, appelant JS, etc.).
    const notYetWired = 'easy' as unknown as Difficulty;
    expect(() => generateMap({ width: 10, height: 10, difficulty: notYetWired, seed: 1 })).toThrow(
      /non reconnue ou pas encore branchée/
    );
  });
});
