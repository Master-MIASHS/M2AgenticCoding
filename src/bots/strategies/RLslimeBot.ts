/**
 * ============================================================
 * RLslimeBot — Slime, version apprentissage
 * ------------------------------------------------------------
 * Pendant du `slimeBot.ts` du mode normal (difficulté : Facile).
 *
 * Fiche d'origine : mouvement aléatoire à vitesse 1, change de
 * direction quand il bute sur un mur, ne pose pas de bombe.
 *
 * Le Slime est l'ennemi FAIBLE du jeu, et c'est un piège à éviter :
 * le Q-learning, laissé libre, produirait un traqueur redoutable et
 * casserait la courbe de difficulté. Son barème est donc
 * volontairement plat — à peine de quoi dériver vers le joueur — et
 * il n'a PAS d'action `wait` : comme dans le mode normal, il bouge
 * toujours.
 *
 * Ce qu'il apprend réellement, et c'est tout : ne pas se jeter dans
 * un souffle, et se cogner un peu moins dans les murs. C'est un
 * progrès honnête sur le mouvement purement aléatoire, sans en faire
 * un ennemi difficile.
 *
 * Ce que le Core ne modélise pas : les dégâts au contact. Voir
 * l'en-tête de rl/rewardKit.ts.
 * ============================================================
 */

import { createRLBot } from '../rl/agent'
import {
  BASE_REWARDS,
  dangerPenalty,
  playerById,
  pursuitReward,
  terminalReward,
} from '../rl/rewardKit'
import { RL_SLIME_POLICY } from '../rl/policies/rlSlimePolicy'
import type { RLAction, RLBotDefinition, RLRewardFn } from '../rl/types'

export const RL_SLIME_TYPE = 'slime' as const

/**
 * Pas de bombe, et pas de `wait` : le Slime se déplace en permanence,
 * comme sa version du mode normal.
 */
export const RL_SLIME_ACTIONS: readonly RLAction[] = ['up', 'right', 'down', 'left']

export const RL_SLIME_REWARDS = {
  death: BASE_REWARDS.death,
  /** Même en cas de réussite, le Slime reste l'ennemi facile. */
  kill: 20,
  /** Dérive très légère vers le joueur : il ne traque pas. */
  closer: 0.3,
  farther: -0.1,
  /** En revanche, fuir le danger est franchement payé : il doit survivre. */
  inDanger: -10,
  /** Se cogner dans un mur : sans gravité, mais inutile. */
  blocked: -0.5,
} as const

export const rlSlimeReward: RLRewardFn = (before, after, selfId) => {
  const terminal = terminalReward(before, after, selfId, RL_SLIME_REWARDS)
  if (terminal !== null) return terminal

  const selfBefore = playerById(before, selfId)
  const selfAfter = playerById(after, selfId)

  let reward = pursuitReward(
    before,
    after,
    selfId,
    RL_SLIME_REWARDS.closer,
    RL_SLIME_REWARDS.farther,
  )

  // Déplacement refusé par le Core : la position n'a pas bougé.
  if (
    selfBefore &&
    selfAfter &&
    selfBefore.position.x === selfAfter.position.x &&
    selfBefore.position.y === selfAfter.position.y
  ) {
    reward += RL_SLIME_REWARDS.blocked
  }

  reward += dangerPenalty(after, selfId, RL_SLIME_REWARDS.inDanger)

  return reward
}

export const RL_SLIME_DEFINITION: RLBotDefinition = {
  type: RL_SLIME_TYPE,
  reward: rlSlimeReward,
  actions: RL_SLIME_ACTIONS,
}

export const RLSlimeBotStrategy = createRLBot(RL_SLIME_TYPE, RL_SLIME_POLICY, RL_SLIME_ACTIONS)
