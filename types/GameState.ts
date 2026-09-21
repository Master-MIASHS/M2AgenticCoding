import type { GameMap } from './Map';
import type { Player } from './Player';
import type { Bomb } from './Bomb';
import type { Explosion } from './Explosion';

export enum GameStatus {
  WAITING = 'WAITING',
  RUNNING = 'RUNNING',
  GAME_OVER = 'GAME_OVER',
}

/**
 * État complet du jeu à un instant donné — la seule source de vérité.
 * Fichier partagé (Phase 0) : toutes les équipes lisent GameState,
 * seule l'équipe Core/Rules le modifie (via les actions de core/actions.ts).
 */
export interface GameState {
  map: GameMap;
  players: Player[];
  bombs: Bomb[];
  explosions: Explosion[];
  status: GameStatus;
}
