import type { Direction } from './Direction';
import type { Position } from './Position';

/**
 * Joueur : position, direction, vitesse et état de vie.
 * Modèle pur — aucun Phaser.Sprite ici, le lien passe par le
 * CharacterRenderer côté Rendering.
 *
 * Les champs de vie et de bombes sont optionnels pour l'instant : absents, l'appelant
 * applique la valeur par défaut de la config Bombs/Objects. Leurs noms reprennent ceux de
 * `Effect.stat` pour qu'un boost modifie directement le champ du même nom.
 */
export interface Player {
  id: string;
  position: Position;
  direction: Direction;
  speed: number;
  alive: boolean;
  /** Points de vie courants ; à 0, le joueur meurt (`alive: false`). */
  health?: number;
  /** Plafond de `health` (soins, cœurs). */
  maxHealth?: number;
  /** Nombre maximum de bombes posées en même temps. */
  bombCapacity?: number;
  /** Portée des bombes posées par ce joueur, en cases de chaque côté du centre. */
  bombRange?: number;
  /**
   * Capacités actives du joueur (boosts, ex. `canPassDestructible` pour le
   * wall-pass, discussion #6). Posée à `true` par `applyEffect` (stat
   * `'ability'`, côté Characters) et à `false` quand un boost temporaire
   * expire (`tick()`, Core).
   */
  abilities?: Record<string, boolean>;
  /**
   * Ticks restants par capacité TEMPORAIRE (boost appliqué avec une
   * `duration`). Décrémentée à chaque `tick()` (Core) : à 0, la capacité
   * est désactivée (voir `abilities`) et sa clé retirée de cette table.
   * Absente = aucune capacité temporaire en cours.
   */
  abilityTimers?: Record<string, number>;
}
