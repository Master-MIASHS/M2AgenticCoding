import { describe, it, expect } from 'vitest';
import { generateMap, type Difficulty } from '../generateMap';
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
