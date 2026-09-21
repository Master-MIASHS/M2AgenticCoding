import type { GameMap } from '../../types/Map';
import type { GameState } from '../../types/GameState';
import type { Player } from '../../types/Player';

/**
 * Crée un état de jeu initial, prêt à jouer : aucune bombe,
 * aucune explosion, status "playing".
 */
export function createInitialState(map: GameMap, players: Player[]): GameState {
  return {
    map,
    players,
    bombs: [],
    explosions: [],
    status: 'playing',
  };
}
