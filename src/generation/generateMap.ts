import type { GameMap } from '../../types/Map';
import type { Rng } from './rng';
import { createRng } from './rng';
import { isMapFullyAccessible } from './grid';
import { generateRandomMap } from './algorithms/random';

/**
 * Difficultés réellement disponibles aujourd'hui dans generateMap().
 *
 * Le projet en prévoit 4 au total (voir la proposition d'architecture et le
 * plan de l'équipe, section 3) : Facile (automate cellulaire, Moustapha),
 * Moyen (Prim, Omia), Difficile (DFS, Akil), Aléatoire (random, ce fichier).
 * Mais seule "random" est câblée sur cette branche pour l'instant : les PR
 * des trois autres algos sont encore ouvertes (#139 pour le DFS, #171 en
 * brouillon pour l'automate cellulaire). Exposer un type plus large que ce
 * qui est réellement branché donnerait un faux contrat public aux équipes
 * qui consomment generateMap() — relevé en review par Ayoub sur la PR #114.
 *
 * Quand une PR d'algorithme est mergée sur main, ce type s'élargit d'une
 * valeur et dispatch() gagne un cas de plus — un changement ciblé à chaque
 * fois, pas une réécriture.
 */
export type Difficulty = 'random';

export interface GenerateMapOptions {
  width: number;
  height: number;
  difficulty: Difficulty;
  /** Pour une carte reproductible (mêmes options + même seed → même carte). */
  seed?: number;
}

/** Nombre d'essais avant d'abandonner si aucune carte accessible n'est trouvée. */
const MAX_RETRIES = 20;

/**
 * Point d'entrée unique de la génération de cartes, celui que les autres
 * équipes appellent sans jamais savoir quel algorithme tourne derrière.
 *
 * generateMap() garantit lui-même l'accessibilité des spawns : même si un
 * algorithme venait à produire une carte invalide, on retire avec une
 * nouvelle seed (dérivée de façon déterministe) jusqu'à MAX_RETRIES. En
 * pratique, chaque algorithme (random compris) fait déjà cette vérification
 * en interne — ce filet est une sécurité en plus, pas la seule garantie.
 */
export function generateMap({ width, height, difficulty, seed }: GenerateMapOptions): GameMap {
  const baseSeed = seed ?? Date.now();

  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    // Seed dérivée mais déterministe : même baseSeed → même suite d'essais.
    const attemptSeed = baseSeed + attempt * 7919; // 7919 = juste un nombre premier pour bien disperser les seeds successives
    const rng: Rng = createRng(attemptSeed);
    const map = dispatch(difficulty, { width, height, rng });

    if (isMapFullyAccessible(map.tiles, map.spawnPoints)) {
      return map;
    }
  }

  throw new Error(
    `generateMap: impossible de générer une carte ${width}x${height} (difficulty="${difficulty}") avec des spawns accessibles après ${MAX_RETRIES} essais`
  );
}

/**
 * Filet de sécurité à l'exécution : même si le type Difficulty n'autorise
 * que "random" aujourd'hui côté TypeScript, cette fonction reste défensive
 * si une valeur invalide arrive quand même au runtime (JS non typé côté
 * appelant, JSON, etc.) — elle échoue alors avec un message explicite
 * plutôt que de laisser passer un comportement silencieusement incorrect.
 */
function dispatch(difficulty: Difficulty, opts: { width: number; height: number; rng: Rng }): GameMap {
  switch (difficulty) {
    case 'random':
      return generateRandomMap(opts);

    default:
      throw new Error(
        `generateMap: difficulty="${String(difficulty)}" non reconnue ou pas encore branchée (en attente de la PR correspondante)`
      );
  }
}
