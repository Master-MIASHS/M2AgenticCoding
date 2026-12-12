import type { Bomb } from './Bomb';
import type { BotEntity } from './BotStrategy';
import type { Explosion } from './Explosion';
import type { Item } from './Item';
import type { GameMap } from './Map';
import type { Player } from './Player';
import type { Position } from './Position';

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
  /**
   * Items retirés de la carte pendant la DERNIÈRE étape, avec la raison
   * (pour que le rendu joue la bonne animation : ramassage, brûlure,
   * disparition). Comme `explosions`, ne décrit que la dernière étape :
   *
   * - `tick()` et `resolveExplosion()` repartent d'une liste vide, puis y
   *   ajoutent `'expired'` (`Item.despawnTimer` arrivé à 0) et `'burned'`
   *   (item posé sur une case de flamme ; un item lâché par une caisse
   *   détruite dans la même détonation n'est pas brûlé) ;
   * - `movePlayer()` et `placeBomb()` acceptés repartent d'une liste vide,
   *   puis `movePlayer` y ajoute `'picked'` (items ramassés) ;
   * - les autres fonctions (`moveEnemy`, `resolveGameRules`, pilote des
   *   ennemis) ne la touchent pas : la liste d'un tick survit donc au
   *   mouvement des ennemis qui le suit (`stepEnemies(tick(state))`).
   *
   * Une action refusée retourne l'état inchangé, liste comprise.
   * Absent = rien n'a été retiré (états créés avant ce champ).
   */
  removedItems?: RemovedItem[];
  /**
   * Mort subite (opt-in) : absente = inactive (défaut de `createInitialState`,
   * donc des scénarios RL). L'app l'active avec `DEFAULT_SUDDEN_DEATH`
   * (`objects/config.ts`). Voir `SuddenDeathConfig` pour la règle complète.
   */
  suddenDeath?: SuddenDeathConfig;
  /**
   * Cases annoncées par la mort subite, dans l'ordre où leur mur tombera
   * (la plus ancienne en tête). Une case y reste `warningTicks` ticks puis
   * devient `WALL` et quitte la liste. Absente ou vide = aucune alerte. Le
   * rendu peut la lire directement (case qui clignote, ombre du mur...).
   */
  dangerWarnings?: Position[];
  /**
   * Contenu caché des caisses (`WALL_DESTRUCTIBLE`), indexé par `"x,y"`.
   * Une caisse absente de la table garde le tirage normal (`maybeDropItem`).
   * Absent = aucune caisse spéciale. Produit par `planCrateContents`
   * (`objects/itemDrop.ts`) ; une entrée est retirée quand sa caisse est
   * détruite (ou écrasée par la mort subite).
   */
  crateContents?: Record<string, CrateContent>;
  /**
   * Statistiques de fin de partie (opt-in : `createInitialState(..., { trackStats: true })`).
   * Absent = non comptées. Voir `GameStats`.
   */
  stats?: GameStats;
  status: GameStatus;
}

/**
 * Mort subite. Ticks comptés sur `GameState.tick` (1 tick = 1 s en jeu).
 *
 * - Rien ne se passe avant `startTick`.
 * - Au tick `startTick + k * stepTicks` (k = 0, 1, 2...), UNE case est
 *   annoncée (ajoutée à `dangerWarnings`) ; `warningTicks` ticks plus tard,
 *   elle devient `WALL` (mur indestructible qui tombe). Joueur ou ennemi
 *   sur la case : mort (joueur : `deathCause: 'sudden-death'`), quels que
 *   soient ses PV, son bouclier ou son invincibilité. Bombe et item sur la
 *   case : retirés sans exploser (item signalé `'expired'` dans
 *   `removedItems`). Une caisse sur la case est écrasée avec son contenu.
 * - Ordre : anneau par anneau, de l'extérieur vers le centre (anneau =
 *   distance au bord de la carte) ; dans un anneau, sens horaire depuis son
 *   coin haut-gauche. Les cases déjà `WALL` sont sautées. Ordre exposé par
 *   `suddenDeathOrder(map)` (`core/suddenDeath.ts`), déterministe.
 * - Centre : la DERNIÈRE case non-`WALL` de l'ordre n'est jamais fermée.
 *   Quand elle est la seule restante (spirale terminée), les ennemis encore
 *   vivants meurent écrasés, et la manche se conclut : un seul joueur
 *   vivant gagne (`'won'`, même en solo sans ennemi), aucun = `'lost'`.
 *   La partie ne peut donc pas durer indéfiniment.
 */
export interface SuddenDeathConfig {
  /** Tick de la première annonce. */
  startTick: number;
  /** Ticks entre deux annonces (>= 1). */
  stepTicks: number;
  /** Ticks entre l'annonce d'une case et la chute de son mur (>= 0). */
  warningTicks: number;
}

/**
 * Contenu d'une caisse spéciale :
 * - `'item'` : lâche TOUJOURS un objet à sa destruction (au lieu du tirage) ;
 * - `'trap'` : fait apparaître sur sa case une bombe déjà allumée
 *   (`ownerId: TRAP_OWNER_ID` = `'trap'`, `timer: TRAP_BOMB_FUSE_TICKS`, portée
 *   `BOMB_DEFAULT_RANGE`) ; aucun objet n'en tombe.
 */
export type CrateContent = 'item' | 'trap';

/**
 * Compteurs de fin de partie, par id de JOUEUR (une clé absente = 0).
 * Attribution : au propriétaire de la bombe dont la FLAMME a produit l'effet
 * (`Explosion.ownerId`). Dans une réaction en chaîne, chaque bombe garde son
 * propriétaire : une caisse ou un ennemi touché par la flamme d'une bombe de
 * p2, déclenchée par une bombe de p1, compte pour p2 (pas pour l'initiateur).
 * Si plusieurs flammes touchent la même caisse/le même ennemi le même tick,
 * la première bombe de la chaîne (ordre de `resolveChainReaction`) l'emporte.
 * Rien n'est compté pour les bombes d'ennemis ou de caisses piégées, ni pour
 * les morts de la mort subite.
 */
export interface GameStats {
  /** Ennemis tués par une explosion d'une bombe du joueur. */
  enemiesKilled: Record<string, number>;
  /** Caisses détruites par une explosion d'une bombe du joueur. */
  cratesDestroyed: Record<string, number>;
  /** Items ramassés par le joueur. */
  itemsPicked: Record<string, number>;
}

/** Un item retiré de la carte, et pourquoi (voir `GameState.removedItems`). */
export interface RemovedItem {
  id: string;
  position: Position;
  reason: 'picked' | 'burned' | 'expired';
}
