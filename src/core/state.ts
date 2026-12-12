import type { GameMap } from '../../types/Map';
import type { CrateContent, GameState, SuddenDeathConfig } from '../../types/GameState';
import type { Player } from '../../types/Player';
import type { BotEntity } from '../../types/BotStrategy';

export type { Position } from '../../types/Position';
export type { Direction } from '../../types/Direction';
export type { Player } from '../../types/Player';
export type { Bomb } from '../../types/Bomb';
export type { Explosion } from '../../types/Explosion';
export type { GameMap } from '../../types/Map';
export { TileType } from '../../types/Map';
export type {
  CrateContent,
  GameState,
  GameStats,
  GameStatus,
  SuddenDeathConfig,
} from '../../types/GameState';

/**
 * Règles optionnelles d'une partie, toutes inactives par défaut (les
 * scénarios RL et les anciens appelants n'en passent aucune).
 */
export interface InitialStateOptions {
  /** Active la mort subite (ex. `DEFAULT_SUDDEN_DEATH` de `objects/config.ts`). */
  suddenDeath?: SuddenDeathConfig;
  /** Contenu caché des caisses, ex. `planCrateContents(map, seed)` (`objects/itemDrop.ts`). */
  crateContents?: Record<string, CrateContent>;
  /** Compte les statistiques de fin de partie (`GameState.stats`). */
  trackStats?: boolean;
}

/**
 * Crée un état de jeu initial, prêt à jouer : aucune bombe, aucune
 * explosion, status "playing", tick 0. `enemies` est optionnel (partie
 * sans ennemis par défaut, #199) pour ne pas casser les appelants existants.
 * `options` active les règles optionnelles (voir `InitialStateOptions`) ;
 * sans option, l'état est exactement celui d'avant ces règles.
 */
export function createInitialState(
  map: GameMap,
  players: Player[],
  enemies: BotEntity[] = [],
  options: InitialStateOptions = {},
): GameState {
  const state: GameState = {
    map,
    players,
    bombs: [],
    explosions: [],
    enemies,
    tick: 0,
    status: 'playing',
  };
  if (options.suddenDeath) {
    state.suddenDeath = { ...options.suddenDeath };
    state.dangerWarnings = [];
  }
  if (options.crateContents) {
    state.crateContents = { ...options.crateContents };
  }
  if (options.trackStats) {
    state.stats = { enemiesKilled: {}, cratesDestroyed: {}, itemsPicked: {} };
  }
  return state;
}
