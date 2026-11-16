import type { Position } from './Position';

/**
 * Variante de bombe. Seule 'normal' existe en V1 ; les armes (marteau, laser...)
 * s'ajouteront ici plus tard sans casser l'existant.
 */
export type BombType = 'normal';

/**
 * Bombe posée par un joueur. `timer` compte à rebours en ticks :
 * quand il atteint 0, la bombe explose au prochain tick().
 *
 * `damage` et `bombType` sont optionnels pour l'instant : le Core les
 * renseignera à la pose (valeur par défaut de la config si absent).
 */
export interface Bomb {
  id: string;
  ownerId: string;
  position: Position;
  range: number;
  timer: number;
  /** Dégâts infligés par l'explosion, copiés du poseur à la pose. */
  damage?: number;
  bombType?: BombType;
}
