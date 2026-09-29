import type { Position } from './Position';

/**
 * Bombe posée par un joueur. `timer` compte à rebours en ticks :
 * quand il atteint 0, la bombe explose au prochain tick().
 */
export interface Bomb {
  id: string;
  ownerId: string;
  position: Position;
  range: number;
  timer: number;
}
