import { describe, it, expect } from 'vitest';
import type { GameMap } from '../../../types/Map';
import type { Rng } from '../rng';
import { createRng } from '../rng';
import { isMapFullyAccessible } from '../grid';

/**
 * Signature commune à tous les algorithmes de génération de l'équipe
 * Generation/Maps — confirmée avec Akil et Moustapha (PR #113 et la suite) :
 * chaque algo reçoit les dimensions et un `rng` optionnel, et renvoie une
 * GameMap complète, avec toujours exactement 4 spawns accessibles.
 */
export type MapAlgorithm = (opts: { width: number; height: number; rng?: Rng }) => GameMap;

const EXPECTED_SPAWN_COUNT = 4;

/**
 * Harnais de test générique et réutilisable : applique les mêmes
 * vérifications à n'importe quel algorithme respectant le contrat commun.
 * Chaque personne de l'équipe n'a qu'à l'appeler depuis son propre fichier
 * de test, avec son propre algo — par exemple pour le DFS d'Akil :
 *
 *   import { testAlgorithmContract } from '../__tests__/testAlgorithmContract';
 *   import { generateDfsMap } from '../algorithms/dfs';
 *   testAlgorithmContract('dfs', generateDfsMap);
 *
 * Pour deux tailles de carte différentes, vérifie :
 * - les dimensions de la carte retournée correspondent à ce qui a été demandé ;
 * - exactement 4 spawns sont placés ;
 * - les spawns sont mutuellement accessibles (isMapFullyAccessible) ;
 * - le déterminisme : même seed → même carte, pixel pour pixel.
 */
export function testAlgorithmContract(nom: string, algo: MapAlgorithm): void {
  describe(`contrat commun — ${nom}`, () => {
    const sizes = [
      { width: 11, height: 9 },
      { width: 16, height: 14 },
    ];

    for (const { width, height } of sizes) {
      describe(`${width}x${height}`, () => {
        it('respecte les dimensions demandées', () => {
          const map = algo({ width, height, rng: createRng(1) });
          expect(map.width).toBe(width);
          expect(map.height).toBe(height);
          expect(map.tiles.length).toBe(height);
          expect(map.tiles.every((row) => row.length === width)).toBe(true);
        });

        it(`place exactement ${EXPECTED_SPAWN_COUNT} spawns`, () => {
          const map = algo({ width, height, rng: createRng(1) });
          expect(map.spawnPoints.length).toBe(EXPECTED_SPAWN_COUNT);
        });

        it('garantit que les spawns sont mutuellement accessibles', () => {
          const map = algo({ width, height, rng: createRng(1) });
          expect(isMapFullyAccessible(map.tiles, map.spawnPoints)).toBe(true);
        });

        it('est déterministe : même seed → même carte', () => {
          const mapA = algo({ width, height, rng: createRng(123) });
          const mapB = algo({ width, height, rng: createRng(123) });
          expect(mapA.tiles).toEqual(mapB.tiles);
          expect(mapA.spawnPoints).toEqual(mapB.spawnPoints);
        });
      });
    }
  });
}
