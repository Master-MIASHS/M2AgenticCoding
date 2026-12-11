/**
 * ============================================================
 * Plan d'entraînement des 6 ennemis RL
 * ------------------------------------------------------------
 * Source unique de vérité : ce fichier décrit COMMENT chaque
 * politique a été produite. La génération des fichiers de
 * politiques et le test de reproductibilité le lisent tous les
 * deux, donc ils ne peuvent pas décrire deux entraînements
 * différents.
 *
 * Changer une récompense, un scénario ou un nombre d'épisodes fait
 * échouer le test de reproductibilité, qui rappelle alors qu'il
 * faut régénérer les politiques.
 * ============================================================
 */

import { RL_BOMBER_DEFINITION } from '../strategies/RLBomberBot'
import { RL_GARDIEN_DEFINITION } from '../strategies/RLGardienBot'
import { RL_GHOST_DEFINITION } from '../strategies/RLGhostBot'
import { RL_SLIME_DEFINITION } from '../strategies/RLSlimeBot'
import { RL_SPRINTER_DEFINITION } from '../strategies/RLSprinterBot'
import { RL_TRACKER_DEFINITION } from '../strategies/RLTrackerBot'
import { bomberEpisode, guardianEpisode, pursuitEpisode, scriptedOpponents } from './scenarios'
import type { GameState } from '../../../types/GameState'
import type { Episode } from './train'
import type { RLBotDefinition } from './types'

/** Une entrée du plan : quoi entraîner, sur quoi, et combien. */
export interface TrainingEntry {
  /** Nom du module de politique, sans extension (ex. 'rlBomberPolicy'). */
  readonly module: string
  /** Nom de la constante exportée (ex. 'RL_BOMBER_POLICY'). */
  readonly constant: string
  /** Identifiant écrit dans la politique. */
  readonly bot: string
  readonly definition: RLBotDefinition
  readonly makeEpisode: (index: number) => Episode
  readonly episodes: number
  readonly seed: number
  /**
   * Comportement des autres joueurs pendant l'entraînement.
   *
   * Tous les ennemis s'entraînent désormais contre un adversaire qui BOUGE
   * (`scriptedOpponents`). Le premier protocole les entraînait contre une
   * cible immobile : ils apprenaient à rejoindre une position, pas à
   * poursuivre quelqu'un.
   */
  readonly opponents: (state: GameState, selfId: string) => GameState
}

/** Graine commune : la date de l'entraînement, pour la traçabilité. */
const SEED = 20261116

/**
 * Les 4 poursuivants partagent les scénarios de poursuite, le Bomber
 * a les siens (il pose des bombes), le Gardien les sien (il tient une
 * zone). Le nombre d'épisodes reste modeste : la suite de tests
 * réentraîne les 6 à chaque exécution, et doit rester rapide en CI.
 */
export const TRAINING_PLAN: readonly TrainingEntry[] = [
  {
    module: 'rlBomberPolicy',
    constant: 'RL_BOMBER_POLICY',
    bot: 'rl-bomber',
    definition: RL_BOMBER_DEFINITION,
    makeEpisode: bomberEpisode,
    episodes: 4000,
    seed: SEED,
    opponents: scriptedOpponents,
  },
  {
    module: 'rlGhostPolicy',
    constant: 'RL_GHOST_POLICY',
    bot: 'rl-ghost',
    definition: RL_GHOST_DEFINITION,
    makeEpisode: pursuitEpisode,
    episodes: 2500,
    seed: SEED,
    opponents: scriptedOpponents,
  },
  {
    module: 'rlTrackerPolicy',
    constant: 'RL_TRACKER_POLICY',
    bot: 'rl-tracker',
    definition: RL_TRACKER_DEFINITION,
    makeEpisode: pursuitEpisode,
    episodes: 2500,
    seed: SEED,
    opponents: scriptedOpponents,
  },
  {
    module: 'rlSprinterPolicy',
    constant: 'RL_SPRINTER_POLICY',
    bot: 'rl-sprinter',
    definition: RL_SPRINTER_DEFINITION,
    makeEpisode: pursuitEpisode,
    episodes: 2500,
    seed: SEED,
    opponents: scriptedOpponents,
  },
  {
    module: 'rlGardienPolicy',
    constant: 'RL_GARDIEN_POLICY',
    bot: 'rl-gardien',
    definition: RL_GARDIEN_DEFINITION,
    makeEpisode: guardianEpisode,
    episodes: 2500,
    seed: SEED,
    opponents: scriptedOpponents,
  },
  {
    module: 'rlSlimePolicy',
    constant: 'RL_SLIME_POLICY',
    bot: 'rl-slime',
    definition: RL_SLIME_DEFINITION,
    makeEpisode: pursuitEpisode,
    episodes: 1500,
    seed: SEED,
    opponents: scriptedOpponents,
  },
]

/** Ticks maximum par épisode, commun à tous les entraînements. */
export const MAX_TICKS = 40
