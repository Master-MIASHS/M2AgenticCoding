import type { Effect } from './Effect';
import type { Position } from './Position';

/**
 * Objet posé sur la carte, à ramasser : boost ou cœur.
 * Il ne porte qu'un `Effect` (données) ; Bombs/Objects ne modifie jamais un personnage.
 */
export interface Item {
  id: string;
  position: Position;
  itemType: 'boost' | 'heart';
  effect: Effect;
  /**
   * Ticks avant disparition ; absent = reste jusqu'au ramassage (ou la
   * brûlure par une explosion). Décrémenté à chaque `tick()` (Core) : à 0,
   * l'item est retiré et signalé dans `GameState.removedItems` (`'expired'`).
   */
  despawnTimer?: number;
}
