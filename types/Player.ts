import type { Direction } from './Direction';
import type { Position } from './Position';

/**
 * Joueur : position, direction, vitesse et état de vie.
 * Modèle pur — aucun Phaser.Sprite ici, le lien passe par le
 * CharacterRenderer côté Rendering.
 */
export interface Player {
  id: string;
  position: Position;
  direction: Direction;
  speed: number;
  alive: boolean;
}
