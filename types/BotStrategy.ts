/**
 * Contrat partagé des stratégies de bots (ennemis).
 *
 * Fichier partagé (Phase 0) : toutes les stratégies de `src/bots/`
 * importent ces types, personne ne les redéfinit de son côté.
 *
 * Avant ce fichier, chaque bot déclarait ses propres `GameState`,
 * `BotStrategy`, `Direction` et `MonsterDefinition` : quatre
 * définitions divergentes de l'état du jeu, et un `TileType` local en
 * minuscules qui ne correspondait à rien — le TrackerBot traversait
 * tous les murs sans que rien ne le signale. D'où ce contrat unique.
 *
 * Les types vraiment communs au projet (`Position`, `Direction`,
 * `GameMap`) sont IMPORTÉS de leurs fichiers respectifs, pas recopiés.
 */

import type { Bomb } from './Bomb';
import type { Direction } from './Direction';
import type { Explosion } from './Explosion';
import type { GameMap } from './Map';
import type { Position } from './Position';

/**
 * Direction d'un bot : les 4 directions du projet, plus `'none'`
 * pour « je ne bouge pas ce tick ».
 *
 * `types/Direction.ts` ne porte pas `'none'`, parce qu'un joueur
 * humain ne demande jamais « ne pas bouger » — il relâche la touche.
 * Un bot, lui, doit pouvoir décider de rester sur place. On étend donc
 * le type partagé au lieu d'en écrire un concurrent.
 */
export type BotDirection = Direction | 'none';

/** Difficulté affichée dans la table de design des 6 ennemis. */
export type Difficulty = 'Facile' | 'Moyen' | 'Difficile';

/**
 * Capacités spéciales des ennemis, telles que leurs fiches les
 * annoncent.
 *
 * Le Core en honore une partie, lue sur `BotEntity.abilities` :
 * - `can_pass_through_destructible_wall` : `canMoveTo` laisse l'ennemi
 *   entrer dans un mur destructible, sans le détruire (le Ghost) ;
 * - `is_immune_to_own_explosion` : lue par `resolveGameRules`.
 * Les autres restent déclaratives — elles décrivent l'intention, et le
 * Core devra les honorer pour qu'elles aient un effet. Le pilote des
 * ennemis (src/bots/driver.ts, `CAPACITES_NON_HONOREES_PAR_LE_CORE`)
 * retire de la vue des stratégies celles qui tromperaient leur décision.
 */
export type BotAbility =
  | 'can_pass_through_destructible_wall'
  | 'can_track_player'
  | 'can_place_bomb'
  | 'is_immune_to_own_explosion'
  | 'can_destroy_blocks'
  | 'none';

/** Statistiques d'un ennemi (table de design). */
export interface BotStats {
  /** Vitesse en cases/tick. */
  speed: number;
  /** Points de vie. */
  hp: number;
  /** Dégâts infligés au joueur. */
  damage: number;
  /** Taux de drop d'objet à la mort (0 = aucun). */
  dropRate?: number;
  /** Portée des bombes, pour les ennemis qui en posent. */
  range?: number;
}

/**
 * Entité ennemie pilotée par une stratégie.
 *
 * Modèle pur — aucun `Phaser.Sprite` ici, le lien passe par le
 * rendu, comme pour `Player`.
 */
export interface BotEntity {
  id: string;
  /** Type d'ennemi : 'ghost', 'tracker', 'bomber'... */
  type: string;
  difficulty: Difficulty;
  position: Position;
  stats: BotStats;
  abilities: BotAbility[];
  alive: boolean;
  /**
   * Orientation courante, mise à jour à chaque déplacement accepté — comme
   * `Player.direction`. Optionnelle et additive : rien ne casse sans elle.
   *
   * Deux usages, au-delà de l'affichage de sprites directionnels :
   * - c'est la seule TRACE DU PASSÉ disponible dans l'état, dont les
   *   stratégies à politique figée ont besoin pour ne pas osciller entre
   *   deux cases (un agent sans mémoire ne sait pas d'où il vient) ;
   * - le Sprinter en a besoin pour savoir s'il garde son cap.
   */
  direction?: Direction;
  /**
   * Variante de l'ennemi, lue par le rendu pour distinguer les modes :
   *  - `'adaptative'` : ennemi adaptatif (clé `adaptive-*`), un brain
   *    d'observation lui est attaché ;
   *  - `'rl'` : ennemi piloté par une politique RL entraînée (clé `rl-*`).
   * Champ absent pour les bots de base.
   */
  variant?: 'adaptative' | 'rl';
}

/** Ce qu'une stratégie a besoin de savoir d'un joueur. */
export interface BotPlayerRef {
  id: string;
  position: Position;
  alive: boolean;
}

/**
 * Vue du jeu consommée par les stratégies de bots.
 *
 * ⚠️ Ce n'est PAS `types/GameState.ts`, et c'est délibéré :
 * le `GameState` du Core ne porte que `players`, sans aucune notion
 * d'ennemi. Tant que Core/Rules ne modélise pas les monstres, les
 * bots ont besoin de cette vue élargie. Le jour où `GameState`
 * portera les ennemis, ce type deviendra un simple alias — et c'est
 * le seul endroit à changer.
 */
export interface BotGameState {
  map: GameMap;
  players: BotPlayerRef[];
  monsters: BotEntity[];
  /** Numéro du tick courant. */
  tick: number;
  /**
   * Bombes posées, et explosions du tick courant.
   *
   * Ajoutés parce que sans eux AUCUNE stratégie ne peut raisonner sur le
   * danger : pas moyen de savoir qu'une case est sous un souffle, donc pas
   * moyen de l'éviter. Les bots de poursuite s'en passaient, les bots qui
   * fuient non.
   *
   * Optionnels et additifs : une vue qui ne les fournit pas reste valide,
   * la stratégie se comporte alors comme s'il n'y avait aucun danger.
   */
  bombs?: Bomb[];
  explosions?: Explosion[];
}

/**
 * Action demandée au Core pour un ennemi, à chaque tick.
 *
 * `speed` est optionnel : seuls les ennemis à vitesse variable (le
 * Tracker, qui accélère en approchant) le renseignent.
 */
export interface BotAction {
  monsterId: string;
  direction: BotDirection;
  /** Vitesse effective ce tick, si l'ennemi en module une. */
  speed?: number;
  /**
   * L'ennemi pose une bombe sur sa case ce tick.
   *
   * Ajouté parce que le contrat ne savait exprimer qu'un déplacement : un
   * Bomber ne pouvait donc pas passer par `BotStrategy`, alors que poser
   * est toute son identité. Le pilote l'honore via `applyEnemyBomb`.
   *
   * `direction: 'none'` avec `bomb: true` signifie « je pose et je ne
   * bouge pas ».
   */
  bomb?: boolean;
}

/** Une stratégie d'ennemi : pure, sans dépendance Phaser ni Svelte. */
export interface BotStrategy {
  decide(state: BotGameState, monsterId: string): BotAction;
}

/** Entrée du registre d'ennemis : comment en créer un, et qui le pilote. */
export interface BotDefinition {
  type: string;
  create: (id: string, position: Position) => BotEntity;
  strategy: BotStrategy;
}

/**
 * Source d'aléatoire, injectable.
 *
 * `AGENT.md` fait de `createRng(seed)` (src/generation/rng.ts) le
 * SEUL PRNG du projet. Ce fichier n'étant pas encore sur `main`
 * (PR #114), les stratégies reçoivent leur aléa par ce type plutôt
 * que d'appeler `Math.random()` chacune dans son coin : les tests
 * peuvent le rendre déterministe, et le jour où #114 sera fusionnée,
 * `createRng` s'y branche sans toucher aux bots.
 */
export type BotRandom = () => number;
