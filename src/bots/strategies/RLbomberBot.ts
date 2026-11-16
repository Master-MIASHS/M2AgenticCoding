/**
 * ============================================================
 * RLbomberBot — Bomber / Artificier, version apprentissage
 * ------------------------------------------------------------
 * Pendant du `bomberBot.ts` du mode normal. Là où celui-ci suit une
 * machine à états écrite à la main ('hunting' / 'retreating'), celui-ci
 * joue une politique de Q-learning entraînée hors-ligne sur les vraies
 * règles du Core.
 *
 * Ce fichier ne contient QUE ce qui est propre au Bomber :
 *   - sa fonction de récompense ;
 *   - les actions qu'il a le droit de jouer ;
 *   - sa politique figée.
 * La discrétisation, la Q-table et l'apprentissage sont partagés
 * dans src/bots/rl/.
 *
 * ⚠️ Écart assumé avec BOMBER_STATS du mode normal : la fiche de
 * l'ennemi annonce `isImmuneToOwnExplosion`, mais le Core ne modélise
 * aucune immunité du poseur (`resolveGameRules` tue quiconque est dans
 * le souffle). L'agent est donc entraîné comme vulnérable à ses propres
 * bombes — il doit apprendre à fuir après avoir posé. Si le Core
 * implémente l'immunité un jour, il suffira de réentraîner : la
 * récompense ci-dessous n'a pas à changer.
 * ============================================================
 */

import type { GameState } from '../../../types/GameState'
import type { Player } from '../../../types/Player'
import { isHitByExplosion } from '../../core/rules'
import { createRLBot } from '../rl/agent'
import { findTarget, isInBlastRange } from '../rl/observation'
import { RL_BOMBER_POLICY } from '../rl/policies/rlBomberPolicy'
import { RL_ACTIONS } from '../rl/types'
import type { RLAction, RLBotDefinition, RLRewardFn } from '../rl/types'

/** Type d'ennemi, aligné sur le mode normal. */
export const RL_BOMBER_TYPE = 'bomber' as const

/** Le Bomber dispose de toutes les actions : il se déplace, pose, et peut attendre. */
export const RL_BOMBER_ACTIONS: readonly RLAction[] = RL_ACTIONS

/* ============================================================
 * Récompense
 * ============================================================ */

/** Barème, regroupé pour qu'un rééquilibrage ne demande pas de relire le code. */
export const RL_BOMBER_REWARDS = {
  /** Mourir est le pire résultat possible, et de loin. */
  death: -100,
  /** Tuer sa cible est l'objectif. */
  kill: 100,
  /** Poser une bombe qui couvre réellement la cible. */
  usefulBomb: 15,
  /** Poser une bombe sans que la cible soit dans le souffle : du bruit. */
  uselessBomb: -3,
  /** Finir le tick dans un souffle : survivable, mais à décourager. */
  inDanger: -8,
  /** Se rapprocher / s'éloigner de la cible. */
  closer: 1,
  farther: -1,
  /** Ne rien faire a un coût, sinon attendre devient une stratégie. */
  idle: -0.2,
} as const

function playerById(state: GameState, id: string): Player | undefined {
  return state.players.find((p) => p.id === id)
}

function manhattan(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y)
}

/**
 * Récompense du Bomber. Calculée en comparant l'état d'avant et
 * celui d'après le tick du Core : elle ne suppose rien, elle observe.
 */
export const rlBomberReward: RLRewardFn = (before, after, selfId, action) => {
  const selfBefore = playerById(before, selfId)
  const selfAfter = playerById(after, selfId)
  if (!selfBefore || !selfAfter) return 0

  // Mort de l'agent : terminal, on n'additionne rien d'autre.
  if (selfBefore.alive && !selfAfter.alive) {
    return RL_BOMBER_REWARDS.death
  }

  const targetBefore = findTarget(before, selfId)
  let reward = 0

  // Cible éliminée : terminal positif.
  if (targetBefore) {
    const targetAfter = playerById(after, targetBefore.id)
    if (targetAfter && !targetAfter.alive) {
      return RL_BOMBER_REWARDS.kill
    }
  }

  if (action === 'bomb') {
    // On cherche la bombe réellement posée par l'agent sur sa case : comparer
    // le nombre de bombes ne dirait rien, le tick ayant pu en faire exploser.
    const ownBomb = after.bombs.find(
      (bomb) =>
        bomb.ownerId === selfId &&
        bomb.position.x === selfBefore.position.x &&
        bomb.position.y === selfBefore.position.y,
    )
    // Couvre-t-elle la cible ? On interroge la règle du Core avec la portée
    // réelle de la bombe, sans supposer de constante.
    const coversTarget =
      ownBomb !== undefined &&
      targetBefore !== null &&
      isHitByExplosion(
        after.map,
        { id: ownBomb.id, position: ownBomb.position, range: ownBomb.range },
        targetBefore.position,
      )
    reward += coversTarget ? RL_BOMBER_REWARDS.usefulBomb : RL_BOMBER_REWARDS.uselessBomb
  } else if (action === 'wait') {
    reward += RL_BOMBER_REWARDS.idle
  } else if (targetBefore) {
    // Déplacement : récompense de progression vers la cible.
    const was = manhattan(selfBefore.position, targetBefore.position)
    const now = manhattan(selfAfter.position, targetBefore.position)
    if (now < was) reward += RL_BOMBER_REWARDS.closer
    else if (now > was) reward += RL_BOMBER_REWARDS.farther
  }

  // Rester dans un souffle actif : l'agent doit apprendre à décrocher.
  if (selfAfter.alive && isInBlastRange(after, selfAfter.position)) {
    reward += RL_BOMBER_REWARDS.inDanger
  }

  return reward
}

/* ============================================================
 * Définition et stratégie jouable
 * ============================================================ */

/** Ce que le registre de mode et le trainer consomment. */
export const RL_BOMBER_DEFINITION: RLBotDefinition = {
  type: RL_BOMBER_TYPE,
  reward: rlBomberReward,
  actions: RL_BOMBER_ACTIONS,
}

/**
 * Le Bomber RL prêt à jouer : politique figée, `decide` pure.
 * Aucun apprentissage en partie.
 */
export const RLBomberBotStrategy = createRLBot(
  RL_BOMBER_TYPE,
  RL_BOMBER_POLICY,
  RL_BOMBER_ACTIONS,
)
