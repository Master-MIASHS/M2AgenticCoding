import { TileType, type GameMap } from '../../../types/Map';
import type { Position } from '../../../types/Position';

/**
 * Mesures communes aux tests des labyrinthes (Prim, DFS) : nombre de caisses,
 * nombre de boucles, issue libre autour des spawns.
 */

const NEIGHBOURS: readonly Position[] = [{ x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 }];

/** Case libre : FLOOR ou SPAWN (praticable sans poser de bombe). */
export function isFree(map: GameMap, { x, y }: Position): boolean {
  const tile = map.tiles[y]?.[x];
  return tile === TileType.FLOOR || tile === TileType.SPAWN;
}

/** Case traversable en comptant les caisses : le joueur peut s'y frayer un chemin. */
export function isTraversable(map: GameMap, pos: Position): boolean {
  return isFree(map, pos) || map.tiles[pos.y]?.[pos.x] === TileType.WALL_DESTRUCTIBLE;
}

export function countCrates(map: GameMap): number {
  return map.tiles.flat().filter((tile) => tile === TileType.WALL_DESTRUCTIBLE).length;
}

/** Part des cases intérieures (hors bordure) occupées par une caisse. */
export function crateDensity(map: GameMap): number {
  return countCrates(map) / ((map.width - 2) * (map.height - 2));
}

/**
 * Nombre de cycles indépendants (arêtes - sommets + composantes) du graphe
 * des cases vérifiant `keep`, voisines en 4-connexité.
 */
export function countCycles(map: GameMap, keep: (map: GameMap, pos: Position) => boolean = isTraversable): number {
  let vertices = 0;
  let edges = 0;
  let components = 0;
  const seen = new Set<string>();
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      if (!keep(map, { x, y })) continue;
      vertices++;
      if (keep(map, { x: x + 1, y })) edges++;
      if (keep(map, { x, y: y + 1 })) edges++;
      if (seen.has(`${x},${y}`)) continue;
      components++;
      seen.add(`${x},${y}`);
      const stack: Position[] = [{ x, y }];
      while (stack.length > 0) {
        const current = stack.pop() as Position;
        for (const d of NEIGHBOURS) {
          const next = { x: current.x + d.x, y: current.y + d.y };
          const key = `${next.x},${next.y}`;
          if (!seen.has(key) && keep(map, next)) {
            seen.add(key);
            stack.push(next);
          }
        }
      }
    }
  }
  return edges - vertices + components;
}

/**
 * Le spawn a au moins 2 cases libres contiguës autour de lui : une voisine
 * libre, elle-même voisine d'une autre case libre (hors spawn). Sinon le
 * joueur n'a nulle part où fuir sa première bombe.
 */
export function spawnHasEscape(map: GameMap, spawn: Position): boolean {
  return NEIGHBOURS.some((d) => {
    const first = { x: spawn.x + d.x, y: spawn.y + d.y };
    if (!isFree(map, first)) return false;
    return NEIGHBOURS.some((e) => {
      const second = { x: first.x + e.x, y: first.y + e.y };
      return !(second.x === spawn.x && second.y === spawn.y) && isFree(map, second);
    });
  });
}
