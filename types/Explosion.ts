import type { Position } from './Position';

/**
 * Explosion produite par tick() quand une bombe atteint timer 0.
 * Transitoire : elle ne survit qu'au tick courant (voir core/actions).
 *
 * `cells` et `damage` sont optionnels pour l'instant : le Rendering
 * utilisera `cells` dès qu'il est présent (sinon il dessine une croix
 * complète de `range` cases).
 */
export interface Explosion {
  id: string;
  position: Position;
  range: number;
  /** Cases réellement touchées, centre inclus, après prise en compte des murs. */
  cells?: Position[];
  /** Dégâts infligés à chaque personnage présent dans `cells`. */
  damage?: number;
}
