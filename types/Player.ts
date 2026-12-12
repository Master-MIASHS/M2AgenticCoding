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
  /** Bouclier courant (boost `shield`, temporaire : voir `boostTimers`). */
  shield?: number;
  /**
   * Ticks restants des boosts TEMPORAIRES de stat (`speed_up`, `shield`,
   * durées `EFFECT_DURATIONS` de `objects/config.ts`). Décrémentée à chaque
   * `tick()` (Core) : à 0, la stat reprend sa valeur de `boostBase` et la
   * clé est retirée. Re-ramasser le même boost pendant qu'il est actif ne
   * cumule pas : la durée est rafraîchie, la stat ne bouge pas.
   * Absente = aucun boost temporaire en cours.
   */
  boostTimers?: { speed?: number; shield?: number };
  /**
   * Valeur de la stat AVANT le boost temporaire en cours, restaurée à son
   * expiration. Mêmes clés que `boostTimers`, présentes et absentes ensemble.
   */
  boostBase?: { speed?: number; shield?: number };
  /**
   * Invincibilité restante, en millisecondes (`INVINCIBILITY_MS` de
   * `objects/config.ts`, posée après chaque dégât de contact ou
   * d'explosion par `resolveGameRules`). Tant qu'elle est > 0, le joueur
   * ne prend aucun dégât. Décrémentée par `advanceTime` (Core), jamais sous 0.
   * Absente = pas invincible.
   */
  invincibleMs?: number;
  /**
   * Ids des ennemis vivants sur la case du joueur lors de la dernière
   * résolution des règles. Un ennemi ne blesse au contact que s'il n'y
   * était pas déjà : le joueur et cet ennemi doivent se séparer puis se
   * retoucher pour un nouveau dégât. Absente = aucun ennemi au contact.
   */
  touchingEnemyIds?: string[];
  /**
   * Cause de la mort, posée par le Core au moment où `alive` passe à `false`
   * (absente tant que le joueur vit) :
   * - `'explosion'` : flamme d'une bombe de joueur ou d'ennemi (y compris la sienne) ;
   * - `'trap'` : flamme d'une bombe de caisse piégée ;
   * - `'enemy'` : contact avec un ennemi ;
   * - `'sudden-death'` : mur de la mort subite tombé sur sa case.
   */
  deathCause?: DeathCause;
  /**
   * Source de la mort quand elle est connue : `ownerId` de la bombe
   * (`'explosion'`, éventuellement l'id du joueur lui-même ; `'trap'` pour
   * une caisse piégée) ou id de l'ennemi (`'enemy'`). Absente pour la mort subite.
   */
  deathSourceId?: string;
}

/** Cause de mort d'un joueur (voir `Player.deathCause`). */
export type DeathCause = 'explosion' | 'enemy' | 'sudden-death' | 'trap';
