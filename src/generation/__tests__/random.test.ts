import { describe, it, expect } from 'vitest';
import { generateRandomMap } from '../algorithms/random';
import { createRng } from '../rng';
import { testAlgorithmContract } from './testAlgorithmContract';

// Applique le harnais commun à l'algo "Aléatoire". Même genre d'appel,
// une ligne, pour Omia (prim), Akil (dfs) et Moustapha (cellularAutomata)
// une fois que testAlgorithmContract existe sur main.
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
});
