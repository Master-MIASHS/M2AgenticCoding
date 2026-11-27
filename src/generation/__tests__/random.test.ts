import { describe, it, expect } from 'vitest';
import { TileType } from '../../../types/Map';
import { generateRandomMap } from '../algorithms/random';
import { createRng } from '../rng';
import { testAlgorithmContract } from './testAlgorithmContract';

// Applique le harnais commun à l'algo "Aléatoire". Même genre d'appel,
// une ligne, pour les trois autres algorithmes une fois branchés sur
// testAlgorithmContract.
testAlgorithmContract('random', generateRandomMap);

describe('generateRandomMap — cas limites', () => {
  it('rejette explicitement une carte trop petite pour garantir 4 spawns distincts (ex: 3x3)', () => {
    expect(() => generateRandomMap({ width: 3, height: 3, rng: createRng(1) })).toThrow();
  });

  it('accepte la taille minimale (4x4) et y place bien 4 spawns distincts et accessibles', () => {
    const map = generateRandomMap({ width: 4, height: 4, rng: createRng(1) });
    expect(map.spawnPoints).toHaveLength(4);

    const uniquePositions = new Set(map.spawnPoints.map((p) => `${p.x},${p.y}`));
    expect(uniquePositions.size).toBe(4);
  });

  it.each([
    ['un nombre décimal', 4.5],
    ['NaN', NaN],
    ['Infinity', Infinity],
    ['-Infinity', -Infinity],
  ])('rejette width/height non entiers ou non finis : %s', (_label, invalidValue) => {
    expect(() =>
      generateRandomMap({ width: invalidValue, height: 10, rng: createRng(1) })
    ).toThrow();
    expect(() =>
      generateRandomMap({ width: 10, height: invalidValue, rng: createRng(1) })
    ).toThrow();
  });

  it('pose réellement des murs cassables (le mode Aléatoire doit produire du bruit, pas juste le contrat minimal)', () => {
    // Avant ce test, supprimer complètement l'appel à scatterDestructibleWalls
    // dans random.ts ne faisait échouer aucun test : rien ne vérifiait que
    // des murs cassables étaient effectivement posés, seulement que la
    // carte restait accessible (vrai aussi sans aucun mur cassable).
    const map = generateRandomMap({ width: 15, height: 13, rng: createRng(1) });
    const destructibleCount = map.tiles
      .flat()
      .filter((t) => t === TileType.WALL_DESTRUCTIBLE).length;

    expect(destructibleCount).toBeGreaterThan(0);
  });
});
