import type { Position } from './Position';

/** Types d'objets ramassables (boosts). */
export type ItemType =
  | 'range'        // +1 portée bombe
  | 'bombCount'    // +1 bombe max simultanée
  | 'speed'        // +1 vitesse déplacement
  | 'health';      // +1 PV (si Player.hp existe)

/** Item posé sur la carte, ramassable par un joueur. */
export interface Item {
  id: string;
  type: ItemType;
  position: Position;
}