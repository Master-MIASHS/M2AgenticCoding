import type { Bomb } from '../../types/Bomb';
import type { GameState } from '../../types/GameState';
import type { Item } from '../../types/Item';
import { TileType } from '../../types/Map';
import type { Position } from '../../types/Position';
import { isHitByExplosion } from '../core/rules';

/** Ce que la page d'aperçu dessine sous les objets : le décor d'une case. */
export type GroundKind = 'wall' | 'wallDestructible' | 'floor' | 'spawn';

/** Tout ce qui se trouve sur une case, prêt à être dessiné. */
export interface CellView {
  position: Position;
  ground: GroundKind;
  bomb?: Bomb;
  item?: Item;
  /** Vrai si la case est touchée par une explosion de ce tick. */
  exploding: boolean;
}

/** Couleurs de la page d'aperçu : les murs indestructibles sont bleus. */
export const VIEW_COLORS = {
  wall: '#2563eb',
  wallDestructible: '#a16207',
  floor: '#e5e7eb',
  spawn: '#bbf7d0',
  bomb: '#111827',
  explosion: '#f97316',
  item: '#a855f7',
} as const;

const GROUND_BY_TILE: Record<TileType, GroundKind> = {
  [TileType.WALL]: 'wall',
  [TileType.WALL_DESTRUCTIBLE]: 'wallDestructible',
  [TileType.FLOOR]: 'floor',
  [TileType.SPAWN]: 'spawn',
};

function key(position: Position): string {
  return `${position.x},${position.y}`;
}

/**
 * Transforme un `GameState` en grille de cases à dessiner : décor, bombe, item
 * et explosion. Fonction pure, qui ne modifie pas l'état. Les cases touchées
 * suivent la règle du Core (`isHitByExplosion`) : `cells` quand il est présent,
 * sinon la croix arrêtée par les murs.
 */
export function describeCells(state: GameState): CellView[][] {
  const bombs = new Map(state.bombs.map((bomb) => [key(bomb.position), bomb]));
  const items = new Map((state.items ?? []).map((item) => [key(item.position), item]));
  return state.map.tiles.map((row, y) =>
    row.map((tile, x) => {
      const position = { x, y };
      return {
        position,
        ground: GROUND_BY_TILE[tile] ?? 'floor',
        bomb: bombs.get(key(position)),
        item: items.get(key(position)),
        exploding: state.explosions.some((explosion) =>
          isHitByExplosion(state.map, explosion, position),
        ),
      };
    }),
  );
}

/** Liste lisible de ce qui existe dans l'état, pour le panneau « objets » de la page. */
export function listObjects(state: GameState): string[] {
  const lines: string[] = [];
  for (const bomb of state.bombs) {
    lines.push(
      `Bombe ${bomb.id.slice(0, 8)} en (${bomb.position.x}, ${bomb.position.y}) : portée ${bomb.range}, explose dans ${bomb.timer} tick(s)`,
    );
  }
  const grid = state.explosions.length > 0 ? state.map.tiles : [];
  for (const explosion of state.explosions) {
    const count =
      explosion.cells?.length ??
      grid.flatMap((row, y) =>
        row.filter((_, x) => isHitByExplosion(state.map, explosion, { x, y })),
      ).length;
    lines.push(
      `Explosion en (${explosion.position.x}, ${explosion.position.y}) : ${count} case(s) touchée(s)`,
    );
  }
  for (const item of state.items ?? []) {
    lines.push(
      `Item ${item.itemType} en (${item.position.x}, ${item.position.y}) : ${item.effect.stat} ${item.effect.value}`,
    );
  }
  return lines;
}
