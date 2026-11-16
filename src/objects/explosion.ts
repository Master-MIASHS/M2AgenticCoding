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
