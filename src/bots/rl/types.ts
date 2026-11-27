/**
 * ============================================================
 * Noyau RL partagé — contrats
 * ------------------------------------------------------------
 * Mode « RL » : les 6 ennemis sont rejoués par des agents de
 * Q-learning tabulaire au lieu de leurs heuristiques du mode
 * normal (src/bots/strategies/*Bot.ts).
 *
 * Choix d'architecture, pour mémoire :
 *
 *  - Q-learning TABULAIRE, sans aucune dépendance : la Q-table
 *    est un dictionnaire creux (seuls les états visités sont
 *    stockés) sérialisable en JSON.
 *  - Politique FIGÉE en partie : l'agent lit sa table et ne la
 *    modifie jamais. L'apprentissage se fait hors-ligne, via
 *    `trainPolicy` (src/bots/rl/train.ts).
 *  - L'environnement d'entraînement est le VRAI Core
 *    (movePlayer / placeBomb / tick), pas une simulation
 *    approximative : ce que l'agent apprend est ce que le jeu
 *    applique.
 *
 * Les types partagés viennent de types/ : on ne redéfinit rien
 * localement (leçon du TrackerBot, qui avait divergé du contrat).
 * ============================================================
 */

import type { Direction } from '../../../types/Direction'
import type { BotGameState } from '../../../types/BotStrategy'

/**
 * Actions possibles à chaque tick. Les 4 directions sont appliquées
 * par `movePlayer`, `bomb` par `placeBomb`, et `wait` ne fait rien.
 */
export type RLAction = Direction | 'bomb' | 'wait'

/** Ordre canonique des actions : il fixe l'index dans la Q-table et les égalités. */
export const RL_ACTIONS: readonly RLAction[] = ['up', 'right', 'down', 'left', 'bomb', 'wait']

/**
 * Clé d'état discrétisée (voir `encodeObservation`). Deux situations
 * de jeu qui partagent cette clé sont indiscernables pour l'agent :
 * c'est tout l'enjeu de la discrétisation.
 */
export type RLStateKey = string

/**
 * Q-table creuse : pour chaque état visité, la valeur estimée de
 * chacune des `RL_ACTIONS` (même ordre, même longueur).
 */
export interface QTableData {
  [state: RLStateKey]: number[]
}

/** Politique figée, telle qu'elle est sérialisée sur disque. */
export interface RLPolicy {
  /** Identifiant du bot auquel cette politique appartient (ex. 'rl-bomber'). */
  readonly bot: string
  /** Graine d'entraînement, pour pouvoir le reproduire à l'identique. */
  readonly seed: number
  /** Nombre d'épisodes d'entraînement ayant produit cette table. */
  readonly episodes: number
  /** Ordre des actions figé à l'écriture, vérifié au chargement. */
  readonly actions: readonly RLAction[]
  readonly q: QTableData
}

/**
 * Récompense propre à un ennemi : c'est le SEUL morceau que chaque
 * RLxxxBot.ts fournit. Tout le reste (discrétisation, politique,
 * apprentissage) est partagé.
 *
 * @param before état avant l'action
 * @param after  état après l'action puis le tick du Core
 * @param selfId entité contrôlée par l'agent
 * @param action action choisie
 */
export type RLRewardFn = (
  before: BotGameState,
  after: BotGameState,
  selfId: string,
  action: RLAction,
) => number

/**
 * Un ennemi en mode RL. `decide` est pure et ne modifie jamais la
 * politique : en partie, l'agent n'apprend pas.
 */
export interface RLBotStrategy {
  /** Type d'ennemi, aligné sur le mode normal (ex. 'bomber'). */
  readonly type: string
  /** Politique figée utilisée par `decide`. */
  readonly policy: RLPolicy
  /** Action choisie pour l'entité `selfId` dans l'état courant. */
  decide(state: BotGameState, selfId: string): RLAction
}

/** Définition complète d'un ennemi RL, côté registre de mode. */
export interface RLBotDefinition {
  readonly type: string
  readonly reward: RLRewardFn
  /** Actions que cet ennemi a le droit de jouer (ex. un Slime ne pose pas de bombe). */
  readonly actions: readonly RLAction[]
}
