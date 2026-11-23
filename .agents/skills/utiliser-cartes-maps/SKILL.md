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
  - Aujourd'hui sur `main` : `generateMap({ width, height })`, carte statique, appelée par `src/app/gameSetup.ts`.
  - **À venir avec #114 :** `generateMap({ width, height, difficulty, seed? })`, qui choisit l'algorithme selon la difficulté. Ne code pas contre une autre signature.
- Niveaux du Lobby :

| `levelId` | Difficulté | Algorithme prévu |
|---|---|---|
| `training-ground` | Facile | automate cellulaire |
| `abandoned-factory` | Moyen | Prim (arrive avec #186, ne pas l'importer avant) |
| `volcanic-labyrinth` | Difficile | DFS |

- Dans les tests : `createEmptyMap` puis `setTile` (`src/generation/grid.ts`). Jamais `Math.random`.

## 4. Ce que garantit Generation/Maps

Pour toute carte renvoyée par `generateMap()` :

1. dimensions exactes ;
2. bordure en `WALL` ;
3. exactement 4 `SPAWN`, reliés sans casser de mur ;
4. avec #114 : même `seed` → même carte.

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
