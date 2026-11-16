/**
 * ============================================================
 * RLsprinterBot — Sprinter / Fonceur, version apprentissage
 * ------------------------------------------------------------
 * Pendant du `sprinterBot.ts` du mode normal (difficulté : Difficile).
 *
 * Fiche d'origine : speed 2.0, hp 1, damage 1, range 0,
 * capacité `can_destroy_blocks`. Machine à états du mode normal :
 * 'patrol' → 'charging' → 'stunned'.
 *
 * Ce que le RL PEUT exprimer ici, et c'est le seul des 6 dans ce cas :
 * la CHARGE EN LIGNE DROITE. `Player.direction` fait partie du contrat
 * partagé et `movePlayer` le met à jour à chaque déplacement, donc la
 * récompense peut comparer la direction d'avant à l'action choisie.
 * On paie donc l'élan — garder son cap, surtout aligné sur la cible —
 * et on pénalise les changements de direction. La politique apprend
 * un comportement de fonceur, sans qu'aucune machine à états ne soit
 * codée à la main.
 *
 * Ce que le Core ne modélise pas : la vitesse 2.0, la destruction de
 * blocs (`can_destroy_blocks`), l'état 'stunned' et les dégâts au
 * contact. Voir l'en-tête de rl/rewardKit.ts.
 * ============================================================
 */

import { createRLBot } from '../rl/agent'
import { findTarget } from '../rl/observation'
import {
  BASE_REWARDS,
  contactReward,
  dangerPenalty,
  isAligned,
  isMove,
  playerById,
  pursuitReward,
  terminalReward,
} from '../rl/rewardKit'
import { RL_SPRINTER_POLICY } from '../rl/policies/rlSprinterPolicy'
import type { RLAction, RLBotDefinition, RLRewardFn } from '../rl/types'

export const RL_SPRINTER_TYPE = 'sprinter' as const

/** Le Sprinter ne pose pas de bombe : il fonce. */
export const RL_SPRINTER_ACTIONS: readonly RLAction[] = ['up', 'right', 'down', 'left', 'wait']

export const RL_SPRINTER_REWARDS = {
  death: BASE_REWARDS.death,
  kill: BASE_REWARDS.kill,
  /** L'ennemi le plus difficile : le contact est très payant. */
  contact: 60,
  closer: 2,
  farther: -2,
  /** Garder son cap : l'élan de la charge. */
  momentum: 1.5,
  /** Charger alors qu'on est aligné sur la cible : le cœur du Sprinter. */
  alignedCharge: 3,
  /** Changer de direction casse la charge. */
  turn: -1.5,
  inDanger: BASE_REWARDS.inDanger,
  /** Un fonceur à l'arrêt n'a aucun sens. */
  idle: -2,
} as const

export const rlSprinterReward: RLRewardFn = (before, after, selfId, action) => {
  const terminal = terminalReward(before, after, selfId, RL_SPRINTER_REWARDS)
  if (terminal !== null) return terminal

  const self = playerById(before, selfId)
  const target = findTarget(before, selfId)

  let reward = contactReward(before, after, selfId, RL_SPRINTER_REWARDS.contact)
  reward += pursuitReward(
    before,
    after,
    selfId,
    RL_SPRINTER_REWARDS.closer,
    RL_SPRINTER_REWARDS.farther,
  )

  if (action === 'wait') {
    reward += RL_SPRINTER_REWARDS.idle
  } else if (isMove(action) && self) {
    // L'élan ne compte que si le déplacement a vraiment eu lieu : se
    // cogner dans un mur laisse la position inchangée.
    const selfAfter = playerById(after, selfId)
    const moved =
      selfAfter !== undefined &&
      (selfAfter.position.x !== self.position.x || selfAfter.position.y !== self.position.y)

    if (moved) {
      reward += action === self.direction ? RL_SPRINTER_REWARDS.momentum : RL_SPRINTER_REWARDS.turn
      if (target && isAligned(self.position, target.position)) {
        reward += RL_SPRINTER_REWARDS.alignedCharge
      }
    } else {
      // Charge dans un mur : ni élan, ni progression.
      reward += RL_SPRINTER_REWARDS.turn
    }
  }

  reward += dangerPenalty(after, selfId, RL_SPRINTER_REWARDS.inDanger)

  return reward
}

export const RL_SPRINTER_DEFINITION: RLBotDefinition = {
  type: RL_SPRINTER_TYPE,
  reward: rlSprinterReward,
  actions: RL_SPRINTER_ACTIONS,
}

export const RLSprinterBotStrategy = createRLBot(
  RL_SPRINTER_TYPE,
  RL_SPRINTER_POLICY,
  RL_SPRINTER_ACTIONS,
)
