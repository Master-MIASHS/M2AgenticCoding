import type { Position } from './Position';

/**
 * Événements de jeu émis à chaque tick pour le rendu (audio, FX, UI).
 * `state.events` est **reset à chaque tick** — ne contient que les événements du tick courant.
 */
export type GameEvent =
  | { type: 'bombPlaced'; bombId: string; position: Position; ownerId: string }
  | { type: 'explosion'; bombId: string; zone: Position[] }
  | { type: 'playerDeath'; playerId: string; position: Position }
  | { type: 'itemPickup'; playerId: string; itemId: string; position: Position }
  | { type: 'blockDestroyed'; position: Position; wasDestructible: boolean };