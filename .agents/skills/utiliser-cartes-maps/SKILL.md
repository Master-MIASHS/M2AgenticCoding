---
name: utiliser-cartes-maps
description: "Utiliser correctement les cartes du projet BOOM! produites par l'équipe Generation/Maps : format GameMap, accès tiles[y][x], types de case, spawns, positions entières, seed et niveaux du Lobby. À utiliser dès qu'une tâche lit, affiche, teste ou fait jouer une carte."
---

# Compétence : utiliser-cartes-maps

**Rôle de l'agent :** Cette fiche explique comment obtenir une carte, comment la lire et quelles erreurs éviter.
> État au 17/11/2026 : pour les points « en cours », vérifie `src/generation/` sur `main`.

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
| `WALL_DESTRUCTIBLE` | non (sauf le Ghost) | oui (prévu) |

- `WALL_DESTRUCTIBLE` : le Ghost (`canPassDestructible`) peut le traverser. **En cours :** sa destruction par une explosion n'est pas encore codée dans le Core.
- La bordure est toujours en `WALL`.
- Les bombes et les bonus ne sont pas des cases.
- Pendant la partie, seul le Core modifie la carte.

## 3. Obtenir une carte

- Dans le jeu : `generateMap()` (`src/generation/generateMap.ts`). **En cours :** version statique ; le choix selon la difficulté arrive avec la v2.
- Niveaux du Lobby :

| `levelId` | Difficulté | Algorithme prévu |
|---|---|---|
| `training-ground` | Facile | automate cellulaire |
| `abandoned-factory` | Moyen | Prim |
| `volcanic-labyrinth` | Difficile | DFS |

- Dans les tests : `createEmptyMap` puis `setTile` (`src/generation/grid.ts`), ou un algorithme avec un `rng` seedé (jamais `Math.random`).

## 4. Prim (niveau Moyen)

- Fichier : `src/generation/algorithms/prim.ts`. **En cours :** pas encore sur `main`.
- Appel : `generatePrimMap({ width, height, rng? })` → `GameMap`. Minimum 5 × 5, sinon `RangeError`.
- Carte produite :
  - un labyrinthe très ramifié (beaucoup d'embranchements, trajets courts) ;
  - la bordure et les piliers (cases aux coordonnées paires) en `WALL` ;
  - environ la moitié des murs entre deux couloirs en `WALL_DESTRUCTIBLE` : les casser ouvre des raccourcis ;
  - 4 `SPAWN` dans les coins, reliés sans casser de mur.

```ts
import { generatePrimMap } from '../generation/algorithms/prim';

const map = generatePrimMap({ width: 15, height: 13 }); // ajoute rng pour une carte reproductible
```

## 5. Ce que garantit Generation/Maps

Contrat commun : `{ width, height, rng? } → GameMap`. Pour toute carte générée :

1. dimensions exactes ;
2. bordure en `WALL` ;
3. exactement 4 `SPAWN`, reliés sans casser de mur ;
4. même seed → même carte.

## 6. Erreurs à éviter

- Modifier `src/generation/` ou `types/` au lieu de le signaler à l'équipe concernée.
- Lire `tiles[x][y]`.
- Mettre des positions en pixels ou décimales dans le `GameState`.

## 7. Exemple

```ts
import { TileType, type GameMap } from '../../types/Map';
import type { Position } from '../../types/Position';

export function isWalkable(map: GameMap, { x, y }: Position): boolean {
  const tile = map.tiles[y]?.[x];
  return tile === TileType.FLOOR || tile === TileType.SPAWN;
}
```
