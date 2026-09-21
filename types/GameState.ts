import type { Bomb } from './Bomb';
import type { Explosion } from './Explosion';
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
  status: GameStatus;
}
