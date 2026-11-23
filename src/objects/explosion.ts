import type { Bomb } from '../../types/Bomb';
import type { GameMap } from '../../types/Map';
import { TileType } from '../../types/Map';
import type { Position } from '../../types/Position';

/** Résultat du calcul de la zone d'explosion d'une bombe. */
export interface BlastZone {
  /**
   * Cases touchées, centre inclus. Même règle que `isHitByExplosion` (Core) :
   * la flamme s'arrête devant un mur, qu'il soit destructible ou non, et ne
   * compte pas la case du mur.
   */
  cells: Position[];
  /** Murs destructibles qui arrêtent la flamme : ils seront détruits ensuite (`destroyBlock`). */
  destructibleHit: Position[];
}

/** Les quatre branches de la croix. */
const DIRECTIONS: readonly Position[] = [
  { x: 0, y: -1 },
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
];

function isInBounds(map: GameMap, position: Position): boolean {
  return position.x >= 0 && position.x < map.width && position.y >= 0 && position.y < map.height;
}

/**
 * Calcule la zone d'une explosion en croix. Fonction pure : ne modifie ni la
 * carte ni la bombe, et ne détruit rien.
 *
 * Une case absente de `tiles` (grille partielle) est traversée, comme dans le Core.
 */
export function computeBlastZone(map: GameMap, bomb: Pick<Bomb, 'position' | 'range'>): BlastZone {
  const { position, range } = bomb;
  if (!isInBounds(map, position)) {
    return { cells: [], destructibleHit: [] };
  }

  const cells: Position[] = [{ x: position.x, y: position.y }];
  const destructibleHit: Position[] = [];

  for (const direction of DIRECTIONS) {
    for (let step = 1; step <= range; step += 1) {
      const cell: Position = {
        x: position.x + direction.x * step,
        y: position.y + direction.y * step,
      };
      if (!isInBounds(map, cell)) {
        break;
      }

      const tile = map.tiles[cell.y]?.[cell.x];
      if (tile === TileType.WALL) {
        break;
      }
      if (tile === TileType.WALL_DESTRUCTIBLE) {
        destructibleHit.push(cell);
        break;
      }

      cells.push(cell);
    }
  }

  return { cells, destructibleHit };
}

/** Une bombe qui explose, avec sa propre zone (portée et dégâts propres à la bombe). */
export interface ChainedExplosion {
  bomb: Bomb;
  zone: BlastZone;
}

function samePosition(a: Position, b: Position): boolean {
  return a.x === b.x && a.y === b.y;
}

/**
 * Résout la réaction en chaîne : à partir des bombes qui explosent d'elles-mêmes
 * (`triggeredIds`), toute autre bombe touchée par une zone explose à son tour,
 * et ainsi de suite. Une bombe explose au plus une fois, ce qui évite les boucles
 * infinies (deux bombes qui se déclenchent mutuellement).
 *
 * Fonction pure : ne modifie ni la carte ni les bombes. Le résultat est dans
 * l'ordre d'explosion (celles du départ d'abord), et les identifiants inconnus
 * sont ignorés. La zone d'une bombe s'arrête sur les murs, donc un mur coupe aussi
 * la chaîne.
 */
export function resolveChainReaction(
  map: GameMap,
  bombs: readonly Bomb[],
  triggeredIds: readonly string[],
): ChainedExplosion[] {
  const exploded = new Set<string>();
  const queue: Bomb[] = [];
  for (const id of triggeredIds) {
    const bomb = bombs.find((candidate) => candidate.id === id);
    if (bomb && !exploded.has(bomb.id)) {
      exploded.add(bomb.id);
      queue.push(bomb);
    }
  }

  const result: ChainedExplosion[] = [];
  for (let index = 0; index < queue.length; index += 1) {
    const bomb = queue[index];
    const zone = computeBlastZone(map, bomb);
    result.push({ bomb, zone });

    for (const other of bombs) {
      if (!exploded.has(other.id) && zone.cells.some((cell) => samePosition(cell, other.position))) {
        exploded.add(other.id);
        queue.push(other);
      }
    }
  }

  return result;
}

/**
 * Détruit un bloc destructible : remplace `WALL_DESTRUCTIBLE` par `FLOOR`
 * (accord #29, point 5 — les blocs restent dans la grille `map.tiles`, pas
 * d'entité `Block` séparée). Le choix `FLOOR` (et non une case vide) a été
 * tranché dans #29 : une case détruite redevient du sol traversable.
 *
 * Fonction pure : renvoie une nouvelle carte, ne modifie pas l'entrée. Si la
 * case n'est pas un bloc destructible (mur, sol, hors limites), renvoie la
 * carte telle quelle — l'appel est donc idempotent et sans effet de bord.
 *
 * Consommateurs : la résolution des explosions (Core, qui parcourt
 * `destructibleHit`) et le bot Sprinter.
 */
export function destroyBlock(map: GameMap, position: Position): GameMap {
  const row = map.tiles[position.y];
  if (!row || row[position.x] !== TileType.WALL_DESTRUCTIBLE) {
    return map;
  }
  const tiles = map.tiles.map((r, y) =>
    y === position.y ? r.map((t, x) => (x === position.x ? TileType.FLOOR : t)) : r,
  );
  return { ...map, tiles };
}
