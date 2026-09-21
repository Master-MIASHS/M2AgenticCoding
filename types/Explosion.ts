import type { Position } from './Position';

/**
 * Explosion produite par tick() quand une bombe atteint timer 0.
 * Transitoire : elle ne survit qu'au tick courant (voir core/actions).
 */
export interface Explosion {
  id: string;
  position: Position;
  range: number;
}
