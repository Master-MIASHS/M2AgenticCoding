/**
 * ============================================================
 * RLTrackerBot — Tracker / Traqueur, version apprentissage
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
import { findTarget } from '../rl/observation'
import { manhattan } from '../shared'
import {
  BASE_REWARDS,
  contactReward,
  dangerPenalty,
  selfById,
  potentialShaping,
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
  /** Poids du façonnage par potentiel, au loin. */
  pursuit: 2,
  /**
   * Poids dans la zone de boost : ce qui rend le Tracker pressant de près,
   * faute de pouvoir accélérer (le Core n'a pas de vitesse par entité).
   */
  pursuitBoosted: 4,
  inDanger: BASE_REWARDS.inDanger,
  /** Un traqueur n'attend pas. */
  idle: -1,
} as const

export const rlTrackerReward: RLRewardFn = (before, after, selfId, action) => {
  const terminal = terminalReward(before, after, selfId, RL_TRACKER_REWARDS)
  if (terminal !== null) return terminal

  const self = selfById(before, selfId)
  const target = findTarget(before, selfId)
  const inBoostZone =
    self !== undefined &&
    target !== null &&
    manhattan(self.position, target.position) <= TRACKER_BOOST_THRESHOLD

  let reward = contactReward(before, after, selfId, RL_TRACKER_REWARDS.contact)
  reward += potentialShaping(
    before,
    after,
    selfId,
    inBoostZone ? RL_TRACKER_REWARDS.pursuitBoosted : RL_TRACKER_REWARDS.pursuit,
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
