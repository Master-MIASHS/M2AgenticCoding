---
name: utiliser-cartes-maps
description: "Utiliser correctement les cartes du projet BOOM! produites par l'équipe Generation/Maps : format GameMap, accès tiles[y][x], types de case, spawns, positions entières et niveaux du Lobby. À utiliser dès qu'une tâche lit, affiche, teste ou fait jouer une carte."
---

# Compétence : utiliser-cartes-maps

**Rôle de l'agent :** Cette fiche explique comment obtenir une carte, comment la lire et quelles erreurs éviter.
> État au 23/11/2026 : pour les points « à venir », vérifie `src/generation/` sur `main`.

## 1. Le format d'une carte

Types dans `types/Map.ts` et `types/Position.ts` :

```ts
interface Position { x: number; y: number }   // colonne x, ligne y
interface GameMap { width: number; height: number; tiles: Tile[][]; spawnPoints: Position[] }
```

- Accès à une case : `map.tiles[y][x]` (la ligne `y` d'abord).
- Les positions sont des numéros de case entiers, jamais des pixels ni des décimales.
- Lis toujours `map.width` et `map.height` : pas de taille fixe.

## 2. Les 4 types de case

| `TileType` | On peut marcher dessus | Cassable |
|---|---|---|
| `FLOOR` | oui | — |
| `SPAWN` | oui | — |
| `WALL` | non | non |
| `WALL_DESTRUCTIBLE` | non (sauf le Ghost) | oui |

- `WALL_DESTRUCTIBLE` : le Ghost (`canPassDestructible`) peut le traverser. Quand une explosion le touche, le Core le remplace par `FLOOR` (`destroyWalls`, `src/core/actions.ts`).
- La bordure est toujours en `WALL`.
- Les bombes et les bonus ne sont pas des cases.
- Pendant la partie, seul le Core modifie la carte.

## 3. Obtenir une carte

- Dans le jeu : `generateMap()` (`src/generation/generateMap.ts`), seul point d'entrée.
  - Signature actuelle : `generateMap({ width, height, difficulty, seed? })`, appelée par `src/app/gameSetup.ts`.
  - `difficulty` est obligatoire : `'random'`, `'cellular'`, `'prim'` ou `'dfs'`. Ne code pas contre une autre signature.
- Niveaux du Lobby :

| `levelId` | Difficulté | Algorithme prévu |
|---|---|---|
| `training-ground` | Facile | automate cellulaire |
| `abandoned-factory` | Moyen | Prim (arrive avec #186, ne pas l'importer avant) |
| `volcanic-labyrinth` | Difficile | DFS |

- Dans les tests : `createEmptyMap` puis `setTile` (`src/generation/grid.ts`). Jamais `Math.random`.

### Difficile : DFS / backtracking

Le niveau `volcanic-labyrinth` est raccordé à `difficulty: 'dfs'` dans
`src/app/gameSetup.ts` (intégration #225, reprise de #192). Depuis un module
de `src/app/`, par exemple :

```ts
import { generateMap } from '../generation/generateMap';

const map = generateMap({
  width: 15,
  height: 13,
  difficulty: 'dfs',
  seed: 42,
});
```

- Dimensions DFS : entiers >= 5 pour chaque axe ; dimensions paires, impaires
  et rectangulaires acceptées.
- Le DFS brut (`algorithms/dfs.ts`) retourne exactement 4 `SPAWN` distincts,
  mutuellement accessibles, et une bordure en `WALL`. Son graphe traversable
  est connecté et sans cycle, avec un chemin unique entre deux cases.
- Le jeu passe par `generateMap`, pas directement par `generateDfsMap` : le
  DFS ne place pas de murs cassables lui-même. Le passage commun
  `scatterDestructibleWalls` en ajoute sur des cases `FLOOR` uniquement si les
  4 spawns restent reliés sans casser de mur. Certaines graines peuvent donc
  ne recevoir aucun mur cassable ; la connexité de toutes les cases de sol
  du labyrinthe brut n'est pas une garantie de cette étape de placement.
- `generateMap` fournit au DFS le RNG partagé `createRng(seed)`
  (`src/generation/rng.ts`). Mêmes dimensions, difficulté et seed donnent la
  même carte. Sans seed explicite, la graine vient de `Date.now()`.
- Pour tester uniquement l'algorithme : `generateDfsMap({ width, height,
  rng: createRng(42) })`. Recréer le RNG pour chaque génération à comparer,
  car chaque appel consomme son état. Les tests dédiés sont dans
  `src/generation/__tests__/dfs.test.ts` ; les tests du dispatcher et des
  murs cassables sont dans `src/generation/__tests__/generateMap.test.ts`.

## 4. Ce que garantit Generation/Maps

Pour toute carte renvoyée par `generateMap()` :

1. dimensions exactes ;
2. bordure en `WALL` ;
3. exactement 4 `SPAWN`, reliés sans casser de mur ;
4. mêmes dimensions, difficulté et `seed` explicite → même carte.

## 5. Erreurs à éviter

- Modifier `src/generation/` ou `types/` au lieu de le signaler à l'équipe concernée.
- Lire `tiles[x][y]`.
- Mettre des positions en pixels ou décimales dans le `GameState`.
- Importer un algorithme qui n'est pas encore sur `main`.

## 6. Exemple

```ts
import { TileType, type GameMap } from '../../types/Map';
import type { Position } from '../../types/Position';

export function isWalkable(map: GameMap, { x, y }: Position): boolean {
  const tile = map.tiles[y]?.[x];
  return tile === TileType.FLOOR || tile === TileType.SPAWN;
}
```
