import type { GameMap } from '../../types/Map';
import type { Rng } from './rng';
import { createRng } from './rng';
import { isMapFullyAccessible, scatterDestructibleWalls } from './grid';
import { generateRandomMap } from './algorithms/random';
import { generateDfsMap } from './algorithms/dfs';
import { generatePrimMap } from './algorithms/prim';
import { generateCellularAutomataMap } from './algorithms/cellularAutomata';

/**
 * Difficultés réellement disponibles aujourd'hui dans generateMap().
 *
 * Le projet en prévoit 4 au total : Facile (automate cellulaire), Moyen
 * (Prim), Difficile (DFS), Aléatoire (random, ce fichier). Elles sont toutes
 * câblées : "cellular" (Facile), "prim" (Moyen), "dfs" (Difficile) et
 * "random" (Aléatoire).
 *
 * Quand un algorithme supplémentaire est mergé sur main, ce type s'élargit
 * d'une valeur et dispatch() gagne un cas de plus — un changement ciblé à
 * chaque fois, pas une réécriture.
 */
export type Difficulty = 'random' | 'cellular' | 'prim' | 'dfs';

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
 * algorithme venait à produire une carte invalide, ou à échouer après avoir
 * épuisé ses propres tentatives internes, on retire avec une nouvelle seed
 * (dérivée de façon déterministe) jusqu'à MAX_RETRIES. En pratique, chaque
 * algorithme (random compris) fait déjà cette vérification en interne — ce
 * filet est une sécurité en plus, pas la seule garantie.
 *
 * generateMap() place aussi des murs cassables sur la carte retournée par
 * l'algorithme (scatterDestructibleWalls, voir grid.ts), mais seulement
 * pour les algorithmes qui n'en placent aucun eux-mêmes — voir
 * DIFFICULTIES_WITH_OWN_DESTRUCTIBLE_WALLS ci-dessous. Un algorithme à
 * couloirs qui place les siens pour ouvrir des raccourcis réfléchis selon
 * la forme de sa carte n'a pas besoin de ce passage générique en plus.
 *
 * scatterDestructibleWalls() vérifie elle-même, mur par mur, que les
 * spawns restent reliés (voir grid.ts), donc ce passage ne peut pas casser
 * une carte par ailleurs valide — pas besoin de revérifier juste après.
 */
export function generateMap({ width, height, difficulty, seed }: GenerateMapOptions): GameMap {
  const baseSeed = seed ?? Date.now();
  let lastError: unknown;

  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    // Seed dérivée mais déterministe : même baseSeed → même suite d'essais.
    const attemptSeed = baseSeed + attempt * 7919; // 7919 = juste un nombre premier pour bien disperser les seeds successives
    const rng: Rng = createRng(attemptSeed);

    try {
      const map = dispatch(difficulty, { width, height, rng });

      if (!DIFFICULTIES_WITH_OWN_DESTRUCTIBLE_WALLS.has(difficulty)) {
        scatterDestructibleWalls(map.tiles, width, height, map.spawnPoints, rng);
      }

      if (isMapFullyAccessible(map.tiles, map.spawnPoints)) {
        return map;
      }
    } catch (error) {
      // Un algorithme peut lever une erreur après avoir épuisé ses propres
      // tentatives internes (ex: generateRandomMap après 50 essais) plutôt
      // que de renvoyer une carte invalide. Sans ce try/catch, cette
      // exception remontait immédiatement et la boucle de retry ci-dessus
      // ne servait jamais à rien pour un tel algorithme : on retente ici
      // avec une seed différente au lieu d'abandonner au premier échec.
      lastError = error;
    }
  }

  const detail = lastError instanceof Error ? ` (dernière erreur : ${lastError.message})` : '';
  throw new Error(
    `generateMap: impossible de générer une carte ${width}x${height} (difficulty="${difficulty}") avec des spawns accessibles après ${MAX_RETRIES} essais${detail}`
  );
}

/**
 * Difficultés dont l'algorithme place déjà ses propres murs cassables, de
 * façon pensée pour la forme de sa carte (ex: un algorithme à couloirs qui
 * les pose entre deux passages pour ouvrir des raccourcis optionnels,
 * jamais nécessaires pour relier les spawns). generateMap() ne déclenche
 * le passage commun scatterDestructibleWalls() que pour les difficultés
 * absentes de cet ensemble.
 *
 * À mettre à jour en même temps que dispatch() ci-dessous, au fur et à
 * mesure que les algorithmes des autres arrivent : ajouter la valeur ici
 * seulement si cet algo gère vraiment ses propres murs cassables (sinon le
 * laisser au passage commun).
 */
// Tous les algorithmes câblés posent aujourd'hui leurs propres murs cassables :
// Prim et DFS les placent entre deux cellules (enrichMaze, maze.ts), là où le
// passage commun, limité au sol, n'en trouvait presque aucun dans un couloir.
const DIFFICULTIES_WITH_OWN_DESTRUCTIBLE_WALLS = new Set<Difficulty>([
  'random',
  'cellular',
  'prim',
  'dfs',
]);

/**
 * Filet de sécurité à l'exécution : même si le type Difficulty n'autorise
 * que les quatre valeurs câblées aujourd'hui côté TypeScript, cette fonction reste défensive
 * si une valeur invalide arrive quand même au runtime (JS non typé côté
 * appelant, JSON, etc.) — elle échoue alors avec un message explicite
 * plutôt que de laisser passer un comportement silencieusement incorrect.
 */
function dispatch(difficulty: Difficulty, opts: { width: number; height: number; rng: Rng }): GameMap {
  switch (difficulty) {
    case 'random':
      return generateRandomMap(opts);

    case 'cellular':
      return generateCellularAutomataMap(opts);

    case 'prim':
      return generatePrimMap(opts);

    case 'dfs':
      return generateDfsMap(opts);

    default:
      throw new Error(
        `generateMap: difficulty="${String(difficulty)}" non reconnue ou pas encore branchée (en attente de la PR correspondante)`
      );
  }
}
