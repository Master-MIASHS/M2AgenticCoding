import type { Bomb } from './Bomb';
import type { Explosion } from './Explosion';
import type { Item } from './Item';
import type { GameMap } from './Map';
import type { Player } from './Player';

/** Statut global de la partie. */
export type GameStatus = 'playing' | 'won' | 'lost';

/**
 * État global de la partie — la source de vérité du jeu.
 * Toutes les équipes consomment cet état ; seule l'équipe Core/Rules
 * est autorisée à le modifier (via les actions de src/core/).
 */
export interface GameState {
  map: GameMap;
  players: Player[];
  bombs: Bomb[];
  explosions: Explosion[];
  /** Objets à ramasser sur la carte. Optionnel tant que le Core ne les gère pas. */
  items?: Item[];
  status: GameStatus;
}
