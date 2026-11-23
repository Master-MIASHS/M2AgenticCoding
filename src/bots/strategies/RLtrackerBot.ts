/**
 * ============================================================
 * RLtrackerBot — Tracker / Traqueur, version apprentissage
 * ------------------------------------------------------------
 * Pendant du `trackerBot.ts` du mode normal (difficulté : Moyen).
 *
 * Fiche d'origine : speed 1.0 → 1.5 si la cible est à portée,
 * hp 1, damage 1, dropRate 0, capacité `can_track_player`.
 *
 * Le Tracker est le poursuivant acharné : il traque sans relâche et
 * ACCÉLÈRE en approchant. Le Core n'ayant pas de vitesse par entité,
 * on traduit cette accélération dans la RÉCOMPENSE : se rapprocher
 * vaut davantage une fois dans la zone de boost (distance ≤ 4, seuil
 * du mode normal) qu'au loin. La politique apprend donc à se montrer
 * plus pressante de près — un comportement, à défaut d'une vitesse.
 *
 * Ce que le Core ne modélise pas : la vitesse (1.0/1.5) et les dégâts
 * au contact. Voir l'en-tête de rl/rewardKit.ts.
 * ============================================================
 */

import { createRLBot } from '../rl/agent'
import { findTarget, manhattan } from '../rl/observation'
import {
  BASE_REWARDS,
  contactReward,
  dangerPenalty,
  playerById,
  pursuitReward,
  terminalReward,
} from '../rl/rewardKit'
import { RL_TRACKER_POLICY } from '../rl/policies/rlTrackerPolicy'
import type { RLAction, RLBotDefinition, RLRewardFn } from '../rl/types'

export const RL_TRACKER_TYPE = 'tracker' as const

/** Le Tracker ne pose pas de bombe. */
export const RL_TRACKER_ACTIONS: readonly RLAction[] = ['up', 'right', 'down', 'left', 'wait']

/** Seuil de « boost » du mode normal : SPEED_BOOST_THRESHOLD = 4. */
export const TRACKER_BOOST_THRESHOLD = 4

export const RL_TRACKER_REWARDS = {
  death: BASE_REWARDS.death,
  kill: BASE_REWARDS.kill,
  contact: 50,
  /**
   * Progression au loin.
   *
   * `closer` doit DOMINER `|farther|`, sinon contourner un obstacle est net
   * négatif (−2 puis +1,5) et l'agent préfère rester collé au mur plutôt
   * que de faire le tour — le piège glouton que le BFS corrige côté mode
   * normal. Un test verrouille cette propriété.
   */
  closer: 2,
  /** Progression dans la zone de boost : ce qui rend le Tracker pressant. */
  closerBoosted: 4,
  farther: -1,
  inDanger: BASE_REWARDS.inDanger,
  /** Un traqueur n'attend pas. */
  idle: -1,
} as const

export const rlTrackerReward: RLRewardFn = (before, after, selfId, action) => {
  const terminal = terminalReward(before, after, selfId, RL_TRACKER_REWARDS)
  if (terminal !== null) return terminal

  const self = playerById(before, selfId)
  const target = findTarget(before, selfId)
  const inBoostZone =
    self !== undefined &&
    target !== null &&
    manhattan(self.position, target.position) <= TRACKER_BOOST_THRESHOLD

  let reward = contactReward(before, after, selfId, RL_TRACKER_REWARDS.contact)
  reward += pursuitReward(
    before,
    after,
    selfId,
    inBoostZone ? RL_TRACKER_REWARDS.closerBoosted : RL_TRACKER_REWARDS.closer,
    RL_TRACKER_REWARDS.farther,
  )
  if (action === 'wait') reward += RL_TRACKER_REWARDS.idle
  reward += dangerPenalty(after, selfId, RL_TRACKER_REWARDS.inDanger)

  return reward
}

export const RL_TRACKER_DEFINITION: RLBotDefinition = {
  type: RL_TRACKER_TYPE,
  reward: rlTrackerReward,
  actions: RL_TRACKER_ACTIONS,
}

export const RLTrackerBotStrategy = createRLBot(
  RL_TRACKER_TYPE,
  RL_TRACKER_POLICY,
  RL_TRACKER_ACTIONS,
)
