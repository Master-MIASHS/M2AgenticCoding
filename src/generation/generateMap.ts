import type { GameMap } from '../../types/Map';
import type { Rng } from './rng';
import { createRng } from './rng';
import { isMapFullyAccessible } from './grid';
import { generateRandomMap } from './algorithms/random';

/**
 * Les 4 niveaux nommés dans la proposition d'architecture du prof
 * (Facile, Moyen, Difficile, Aléatoire), un par algorithme de l'équipe.
 * "random" n'est pas un palier de difficulté au sens strict, mais a sa
 * place dans ce type au même titre que les autres (voir plan, section 3).
 */
export type Difficulty = 'easy' | 'medium' | 'hard' | 'random';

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
 * v2 : dispatch réel selon `difficulty` (remplace la carte statique de la
 * v1). Pour l'instant seul "random" est branché (algorithms/random.ts) ;
 * "easy" (automate cellulaire, Moustapha), "medium" (Prim, Omia) et "hard"
 * (DFS, Akil) seront ajoutés au fur et à mesure que leurs PR arrivent —
 * un cas de plus dans dispatch(), rien d'autre à changer ici.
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

function dispatch(difficulty: Difficulty, opts: { width: number; height: number; rng: Rng }): GameMap {
  switch (difficulty) {
    case 'random':
      return generateRandomMap(opts);

    // TODO(Moustapha): case 'easy' -> algorithms/cellularAutomata.ts
    // TODO(Omia):      case 'medium' -> algorithms/prim.ts
    // TODO(Akil):      case 'hard' -> algorithms/dfs.ts

    default:
      throw new Error(
        `generateMap: difficulty="${difficulty}" pas encore branchée (en attente de la PR correspondante)`
      );
  }
}
