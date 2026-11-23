/**
 * ============================================================
 * RLGhostBot — Ghost / Fantôme, version apprentissage
 * ------------------------------------------------------------
 * Pendant du `GhostBot.ts` du mode normal (difficulté : Facile).
 *
 * Fiche d'origine : speed 0.5, hp 1, damage 1, dropRate 0,
 * capacité `can_pass_through_destructible_wall`.
 *
 * ⚠️ DEUX capacités de la fiche ne sont PAS modélisées par le Core,
 * et le mode RL ne les simule pas de son côté :
 *
 *   - La TRAVERSÉE DES MURS DESTRUCTIBLES. `canMoveTo` bloque
 *     WALL_DESTRUCTIBLE pour tout le monde, sans regarder les
 *     capacités. Cet agent est donc entraîné comme un poursuivant
 *     qui CONTOURNE les murs. C'est précisément ce qui distingue le
 *     Ghost du Tracker dans le mode normal : ici, cette distinction
 *     disparaît.
 *   - La LENTEUR (0.5). `movePlayer` avance d'une case par tick pour
 *     tout le monde.
 *
 * Conséquence assumée : à ce stade, RLGhostBot et RLtrackerBot
 * apprennent la même tâche, avec des barèmes légèrement différents.
 * Les différencier vraiment demande que le Core implémente d'abord
 * vitesse et traversée de murs — ce n'est pas au mode RL de
 * réinventer les règles dans son coin.
 * ============================================================
 */

import { createRLBot } from '../rl/agent'
import {
  BASE_REWARDS,
  contactReward,
  dangerPenalty,
  pursuitReward,
  terminalReward,
} from '../rl/rewardKit'
import { RL_GHOST_POLICY } from '../rl/policies/rlGhostPolicy'
import type { RLAction, RLBotDefinition, RLRewardFn } from '../rl/types'

export const RL_GHOST_TYPE = 'ghost' as const

/**
 * Le Ghost ne pose pas de bombe : il poursuit et touche.
 *
 * PAS d'action `wait` non plus : un poursuivant qui s'arrête ne traque
 * plus. Ce n'est pas qu'une question de fidélité à la fiche — avec une
 * politique FIGÉE et déterministe, un état où `wait` l'emporte est un
 * piège sans retour : l'agent attend, revient dans le même état, et
 * reste bloqué indéfiniment. C'est exactement ce qui figeait le Ghost.
 * Seul le Gardien conserve `wait`, parce que tenir sa position est sa
 * mission.
 */
export const RL_GHOST_ACTIONS: readonly RLAction[] = ['up', 'right', 'down', 'left']

export const RL_GHOST_REWARDS = {
  death: BASE_REWARDS.death,
  kill: BASE_REWARDS.kill,
  /** Atteindre le corps à corps : son seul moyen d'agir sur le joueur. */
  contact: 40,
  /**
   * Poursuite patiente plutôt que fulgurante : progression peu payée, mais
   * `closer` reste au niveau de `|farther|` pour qu'un contournement ne soit
   * jamais pénalisant (voir le test sur cette propriété).
   */
  closer: 1,
  farther: -1,
  inDanger: BASE_REWARDS.inDanger,
  /** Un Ghost qui attend n'est pas menaçant, mais la fiche le dit lent. */
  idle: -0.3,
} as const

export const rlGhostReward: RLRewardFn = (before, after, selfId, action) => {
  const terminal = terminalReward(before, after, selfId, RL_GHOST_REWARDS)
  if (terminal !== null) return terminal

  let reward = contactReward(before, after, selfId, RL_GHOST_REWARDS.contact)
  reward += pursuitReward(
    before,
    after,
    selfId,
    RL_GHOST_REWARDS.closer,
    RL_GHOST_REWARDS.farther,
  )
  if (action === 'wait') reward += RL_GHOST_REWARDS.idle
  reward += dangerPenalty(after, selfId, RL_GHOST_REWARDS.inDanger)

  return reward
}

export const RL_GHOST_DEFINITION: RLBotDefinition = {
  type: RL_GHOST_TYPE,
  reward: rlGhostReward,
  actions: RL_GHOST_ACTIONS,
}

export const RLGhostBotStrategy = createRLBot(RL_GHOST_TYPE, RL_GHOST_POLICY, RL_GHOST_ACTIONS)
