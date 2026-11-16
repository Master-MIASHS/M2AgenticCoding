/**
 * ============================================================
 * Modes de jeu côté ennemis
 * ------------------------------------------------------------
 * - 'normal' : les ennemis suivent les heuristiques écrites à la
 *   main dans src/bots/strategies/*Bot.ts.
 * - 'rl'     : les mêmes ennemis sont rejoués par des agents de
 *   Q-learning à politique figée (src/bots/strategies/RL*Bot.ts).
 *
 * ⚠️ État des lieux, pour éviter un malentendu : à ce jour, AUCUN
 * ennemi du mode normal n'est branché dans la boucle de jeu — en
 * dehors des tests, personne n'importe src/bots/strategies/. De
 * plus ces 6 ennemis n'ont pas d'interface commune (les uns
 * exposent `decide`, les autres un `update` qui mute l'entité,
 * d'autres des fonctions libres).
 *
 * Ce registre ne prétend donc PAS unifier les deux modes : il
 * expose les ennemis RL, qui partagent, eux, un vrai contrat
 * (`RLBotStrategy`). Brancher le mode normal demandera d'abord de
 * lui donner une interface commune — c'est le rôle de
 * types/BotStrategy.ts, aujourd'hui encore un simple TODO.
 * ============================================================
 */

import { RLBomberBotStrategy } from './strategies/RLbomberBot'
import { RLGardienBotStrategy } from './strategies/RLgardienBot'
import { RLGhostBotStrategy } from './strategies/RLGhostBot'
import { RLSlimeBotStrategy } from './strategies/RLslimeBot'
import { RLSprinterBotStrategy } from './strategies/RLsprinterBot'
import { RLTrackerBotStrategy } from './strategies/RLtrackerBot'
import type { RLBotStrategy } from './rl/types'

/** Mode de jeu sélectionné pour les ennemis. */
export type BotMode = 'normal' | 'rl'

/** Les 6 ennemis du mode RL, indexés par type d'ennemi. */
export const RL_STRATEGIES: Readonly<Record<string, RLBotStrategy>> = {
  [RLBomberBotStrategy.type]: RLBomberBotStrategy,
  [RLGhostBotStrategy.type]: RLGhostBotStrategy,
  [RLTrackerBotStrategy.type]: RLTrackerBotStrategy,
  [RLSprinterBotStrategy.type]: RLSprinterBotStrategy,
  [RLGardienBotStrategy.type]: RLGardienBotStrategy,
  [RLSlimeBotStrategy.type]: RLSlimeBotStrategy,
}

/** Types d'ennemis jouables en mode RL. */
export function rlBotTypes(): string[] {
  return Object.keys(RL_STRATEGIES).sort()
}

/**
 * Stratégie RL d'un type d'ennemi, ou `null` s'il n'a pas encore
 * sa version apprise. L'appelant retombe alors sur le mode normal.
 */
export function rlStrategyFor(type: string): RLBotStrategy | null {
  return RL_STRATEGIES[type] ?? null
}
