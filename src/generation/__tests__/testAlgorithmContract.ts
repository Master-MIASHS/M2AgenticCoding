import { describe, it, expect } from 'vitest';
import { TileType, type GameMap } from '../../../types/Map';
import type { Rng } from '../rng';
import { createRng } from '../rng';
import { isMapFullyAccessible } from '../grid';

/**
 * Signature commune à tous les algorithmes de génération de l'équipe
 * Generation/Maps : chaque algo reçoit les dimensions et un `rng` optionnel,
 * et renvoie une GameMap complète, avec toujours exactement 4 spawns
 * accessibles.
 */
export type MapAlgorithm = (opts: { width: number; height: number; rng?: Rng }) => GameMap;

const EXPECTED_SPAWN_COUNT = 4;

/**
 * Harnais de test générique et réutilisable : applique les mêmes
 * vérifications à n'importe quel algorithme respectant le contrat commun.
 * Chaque personne de l'équipe n'a qu'à l'appeler depuis son propre fichier
 * de test, avec son propre algo, par exemple :
 *
 *   import { testAlgorithmContract } from '../__tests__/testAlgorithmContract';
 *   import { generateDfsMap } from '../algorithms/dfs';
 *   testAlgorithmContract('dfs', generateDfsMap);
 *
 * Pour deux tailles de carte différentes, vérifie :
 * - les dimensions de la carte retournée correspondent à ce qui a été demandé ;
 * - exactement 4 spawns sont placés ;
 * - les spawns sont mutuellement accessibles (isMapFullyAccessible) ;
 * - la carte est entourée d'un pourtour de murs indestructibles (garantie
 *   universelle : un algorithme de génération de carte jouable doit
 *   toujours fermer ses bords, quelle que soit sa forme interne) ;
 * - le déterminisme : même seed → même carte, pixel pour pixel.
 *
 * Ne vérifie en revanche pas la présence de murs cassables : certains
 * algorithmes les posent eux-mêmes (ex: random.ts), d'autres délèguent ce
 * passage à generateMap() (voir DIFFICULTIES_WITH_OWN_DESTRUCTIBLE_WALLS
 * dans generateMap.ts) — ce n'est donc pas une garantie de l'algorithme pris
 * isolément, et chaque algorithme qui en pose doit avoir son propre test
 * dédié (voir random.test.ts).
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

        it(`place exactement ${EXPECTED_SPAWN_COUNT} spawns, tous à des positions distinctes`, () => {
          const map = algo({ width, height, rng: createRng(1) });
          expect(map.spawnPoints.length).toBe(EXPECTED_SPAWN_COUNT);

          const uniquePositions = new Set(map.spawnPoints.map((p) => `${p.x},${p.y}`));
          expect(uniquePositions.size).toBe(EXPECTED_SPAWN_COUNT);
        });

        it('garantit que les spawns sont mutuellement accessibles', () => {
          const map = algo({ width, height, rng: createRng(1) });
          expect(isMapFullyAccessible(map.tiles, map.spawnPoints)).toBe(true);
        });

        it("entoure la carte d'un pourtour de murs indestructibles", () => {
          const map = algo({ width, height, rng: createRng(1) });

          for (let x = 0; x < width; x++) {
            expect(map.tiles[0][x]).toBe(TileType.WALL);
            expect(map.tiles[height - 1][x]).toBe(TileType.WALL);
          }
          for (let y = 0; y < height; y++) {
            expect(map.tiles[y][0]).toBe(TileType.WALL);
            expect(map.tiles[y][width - 1]).toBe(TileType.WALL);
          }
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
