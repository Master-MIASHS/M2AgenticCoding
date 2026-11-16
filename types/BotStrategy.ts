import type { GameState } from './GameState';
import type { Position } from './Position';
import type { Direction } from './Direction';

/** Action qu'un bot peut décider d'exécuter. */
export type BotAction =
  | { type: 'move'; direction: Direction }
  | { type: 'placeBomb' }
  | { type: 'wait' };

/**
 * Stratégie de bot — interface stable consommée par l'équipe Bots.
 * `decide` peut être synchrone (heuristiques) ou asynchrone (RL/inférence).
 */
export interface BotStrategy {
  /** Identifiant unique de la stratégie (ex: 'random', 'safe', 'rl-v1'). */
  id: string;
  /** Nom lisible pour debug/UI. */
  name: string;
  /**
   * Décide l'action du bot pour ce tick.
   * @param state État complet du jeu (lecture seule)
   * @param playerId ID du bot contrôlé
   * @returns Action à exécuter (Promise si inférence RL)
   */
  decide(state: GameState, playerId: string): BotAction | Promise<BotAction>;
  /** Métadonnées optionnelles (version modèle, RL vs heuristique, etc.). */
  metadata?: { isRL?: boolean; modelVersion?: string; description?: string };
}