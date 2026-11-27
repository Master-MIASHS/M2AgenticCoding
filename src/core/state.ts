import type { GameMap } from '../../types/Map';
import type { GameState } from '../../types/GameState';
import type { Player } from '../../types/Player';
import type { BotEntity } from '../../types/BotStrategy';

export type { Position } from '../../types/Position';
export type { Direction } from '../../types/Direction';
export type { Player } from '../../types/Player';
export type { Bomb } from '../../types/Bomb';
export type { Explosion } from '../../types/Explosion';
export type { GameMap } from '../../types/Map';
export { TileType } from '../../types/Map';
export type { GameState, GameStatus } from '../../types/GameState';

/**
 * Crée un état de jeu initial, prêt à jouer : aucune bombe, aucune
 * explosion, status "playing", tick 0. `enemies` est optionnel (partie
 * sans ennemis par défaut, #199) pour ne pas casser les appelants existants.
 */
export function createInitialState(
  map: GameMap,
  players: Player[],
  enemies: BotEntity[] = [],
): GameState {
  return {
    map,
    players,
    bombs: [],
    explosions: [],
    enemies,
    tick: 0,
    status: 'playing',
  };
}
