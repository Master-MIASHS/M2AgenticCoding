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
 * Liste globale dédoublonnée des murs destructibles touchés par une chaîne
 * (point 2 de #183, option A) : un mur touché par plusieurs bombes de la même
 * chaîne n'apparaît qu'une fois, dans l'ordre d'explosion.
 *
 * Le Core la lit pour `destroyWalls` / l'apparition d'items (tâche 3.2), à la
 * place du `chain.flatMap(({ zone }) => zone.destructibleHit)` qui doublonnait
 * un mur touché deux fois — et donc tirait `ITEM_DROP_CHANCE` deux fois.
 *
 * Fonction pure : ne modifie ni la chaîne ni les zones.
 */
export function collectDestructibleHit(chain: readonly ChainedExplosion[]): Position[] {
  const seen = new Set<string>();
  const walls: Position[] = [];
  for (const { zone } of chain) {
    for (const wall of zone.destructibleHit) {
      const key = `${wall.x},${wall.y}`;
      if (!seen.has(key)) {
        seen.add(key);
        walls.push(wall);
      }
    }
  }
  return walls;
}
