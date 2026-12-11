/**
 * ============================================================
 * RLGardienBot — Gardien, version apprentissage
 * ------------------------------------------------------------
 * Pendant du `gardienBot.ts` du mode normal (difficulté : moyen à
 * difficile).
 *
 * Fiche d'origine : 3 PV, vitesse 1, bouclier encaissant 2 coups
 * frontaux puis se régénérant après un cooldown, et pivot pour
 * garder le bouclier face au joueur.
 *
 * C'est le SEUL des 6 à ne pas poursuivre : il TIENT UNE ZONE. Sa
 * récompense est donc l'inverse de celle des poursuivants — il est
 * payé pour rester près de son poste et s'interposer, pas pour
 * foncer sur la cible.
 *
 * Choix de modélisation du « poste » : le centre de la carte
 * (`mapCentre`). Le Core n'assigne aucun poste à une entité, et une
 * fonction de récompense ne voit que deux états — jamais la position
 * de départ de l'épisode. Prendre le centre est explicite et
 * reproductible ; le jour où le Core portera un poste par entité, il
 * suffira de remplacer `mapCentre` ici.
 *
 * Ce que le Core ne modélise pas : les 3 PV, le bouclier et son
 * cooldown, le pivot. `resolveGameRules` tue en un coup. Voir
 * l'en-tête de rl/rewardKit.ts.
 * ============================================================
 */

import { createRLBot } from '../rl/agent'
import { findTarget } from '../rl/observation'
import { manhattan } from '../shared'
import {
  BASE_REWARDS,
  dangerPenalty,
  mapCentre,
  selfById,
  terminalReward,
} from '../rl/rewardKit'
import { RL_GARDIEN_POLICY } from '../rl/policies/rlGardienPolicy'
import type { RLAction, RLBotDefinition, RLRewardFn } from '../rl/types'

export const RL_GARDIEN_TYPE = 'gardien' as const

/** Le Gardien ne pose pas de bombe : il bloque le passage. */
export const RL_GARDIEN_ACTIONS: readonly RLAction[] = ['up', 'right', 'down', 'left', 'wait']

/** Rayon de la zone gardée, en cases. */
export const GARDIEN_POST_RADIUS = 2

export const RL_GARDIEN_REWARDS = {
  death: BASE_REWARDS.death,
  /** Éliminer n'est pas sa mission ; la prime reste modeste. */
  kill: 40,
  /** Être dans sa zone, à chaque tick : sa récompense de fond. */
  onPost: 2,
  /** Pénalité par case d'écart au-delà du rayon : il est tenu en laisse. */
  perCellAway: -1.5,
  /** S'interposer : se trouver entre l'intrus et le centre. */
  interposed: 3,
  inDanger: BASE_REWARDS.inDanger,
  /** Contrairement aux poursuivants, attendre au poste est légitime. */
  idle: 0,
} as const

export const rlGardienReward: RLRewardFn = (before, after, selfId, action) => {
  const terminal = terminalReward(before, after, selfId, RL_GARDIEN_REWARDS)
  if (terminal !== null) return terminal

  const self = selfById(after, selfId)
  if (!self || !self.alive) return 0

  const centre = mapCentre(after)
  const distanceToPost = manhattan(self.position, centre)

  let reward =
    distanceToPost <= GARDIEN_POST_RADIUS
      ? RL_GARDIEN_REWARDS.onPost
      : (distanceToPost - GARDIEN_POST_RADIUS) * RL_GARDIEN_REWARDS.perCellAway

  // S'interposer : plus près du centre que l'intrus, et sur son chemin.
  const intruder = findTarget(after, selfId)
  if (intruder) {
    const intruderToPost = manhattan(intruder.position, centre)
    if (distanceToPost < intruderToPost) {
      reward += RL_GARDIEN_REWARDS.interposed
    }
  }

  if (action === 'wait') reward += RL_GARDIEN_REWARDS.idle
  reward += dangerPenalty(after, selfId, RL_GARDIEN_REWARDS.inDanger)

  return reward
}

export const RL_GARDIEN_DEFINITION: RLBotDefinition = {
  type: RL_GARDIEN_TYPE,
  reward: rlGardienReward,
  actions: RL_GARDIEN_ACTIONS,
}

export const RLGardienBotStrategy = createRLBot(
  RL_GARDIEN_TYPE,
  RL_GARDIEN_POLICY,
  RL_GARDIEN_ACTIONS,
)
