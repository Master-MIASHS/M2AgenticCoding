import type { Bomb } from './Bomb';
import type { BotEntity } from './BotStrategy';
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
  /**
   * Ennemis pilotés par une stratégie de `src/bots/` (#199). Réutilise
   * `BotEntity` plutôt qu'un type concurrent : le jour où ce champ est
   * toujours présent, `BotGameState` (types/BotStrategy.ts) devient un
   * simple alias de `GameState`, comme annoncé dans son docblock.
   * Optionnel tant qu'aucune partie n'en charge.
   */
  enemies?: BotEntity[];
  /**
   * Numéro du tick courant, dont certaines stratégies ont besoin
   * (ex. le Tracker accélère en approchant). Optionnel tant que `tick()`
   * ne l'incrémente pas encore partout (parties créées avant ce champ).
   */
  tick?: number;
  status: GameStatus;
}
