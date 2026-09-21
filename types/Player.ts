import type { Direction } from './Direction';
import type { Position } from './Position';

/**
 * État logique d'un joueur, indépendant de Svelte et de Phaser.
 */
export interface Player {
  id: string;
  position: Position;
  direction: Direction;
  speed: number;
  alive: boolean;
  bombCount: number;
  bombRange: number;
}
