/**
 * ============================================================
 * Les six ennemis RL, au format du registre partagé
 * ------------------------------------------------------------
 * Chaque bot RL est exposé sous une clé PRÉFIXÉE : `rl-ghost`,
 * `rl-tracker`, etc.
 *
 * ── Pourquoi des clés distinctes ──────────────────────────────
 *
 * `BOT_REGISTRY` est indexé par type d'ennemi, et il n'y a qu'une
 * case par type. Or le projet a maintenant trois comportements pour
 * un même `ghost` : celui de base, l'adaptatif (#198) et le RL.
 * Chacun en remplaçant la case, le dernier fusionné gagnerait et les
 * deux autres deviendraient inatteignables.
 *
 * Les modes de jeu existaient déjà dans les issues (#154 Adaptatif,
 * #155 RL) mais pas dans le code : les clés préfixées les y
 * introduisent, sans mécanisme nouveau à inventer et sans toucher aux
 * entrées des autres équipes.
 *
 * ── Pourquoi un adaptateur ───────────────────────────────────
 *
 * Le contrat veut une `BotAction` (`{ monsterId, direction, bomb? }`)
 * là où une politique RL produit une `RLAction` ('up' | 'bomb' |
 * 'wait'...). La conversion est ici, et nulle part ailleurs.
 * ============================================================
 */

import type {
  BotAction,
  BotDefinition,
  BotEntity,
  BotGameState,
  BotStrategy,
} from '../../../types/BotStrategy'
import type { Position } from '../../../types/Position'
import { RLBomberBotStrategy } from '../strategies/RLBomberBot'
import { RLGardienBotStrategy } from '../strategies/RLGardienBot'
import { RLGhostBotStrategy } from '../strategies/RLGhostBot'
import { RLSlimeBotStrategy } from '../strategies/RLSlimeBot'
import { RLSprinterBotStrategy } from '../strategies/RLSprinterBot'
import { RLTrackerBotStrategy } from '../strategies/RLTrackerBot'
import type { RLBotStrategy } from './types'

/** Préfixe des clés du mode RL dans le registre partagé. */
export const RL_KEY_PREFIX = 'rl-'

/** Clé de registre d'un ennemi RL, à partir de son type de base. */
export function rlKey(baseType: string): string {
  return `${RL_KEY_PREFIX}${baseType}`
}

/** Vrai si cette clé désigne un ennemi du mode RL. */
export function isRlKey(key: string): boolean {
  return key.startsWith(RL_KEY_PREFIX)
}

/** Type de base d'un ennemi RL (`rl-ghost` → `ghost`). */
export function baseTypeOf(key: string): string {
  return isRlKey(key) ? key.slice(RL_KEY_PREFIX.length) : key
}

/**
 * Adapte une politique RL au contrat `BotStrategy`.
 *
 * Deux traductions :
 *   - `RLAction` → `BotAction`. 'bomb' devient `{ direction: 'none',
 *     bomb: true }` — l'ennemi pose sans bouger ; 'wait' devient
 *     `direction: 'none'` ; une direction passe telle quelle.
 *   - la clé du registre est préfixée, mais l'entité garde un `type`
 *     préfixé lui aussi, pour que le pilote la retrouve.
 */
function asBotStrategy(rl: RLBotStrategy): BotStrategy {
  return {
    decide(state: BotGameState, monsterId: string): BotAction {
      const action = rl.decide(state, monsterId)

      if (action === 'bomb') return { monsterId, direction: 'none', bomb: true }
      if (action === 'wait') return { monsterId, direction: 'none' }

      return { monsterId, direction: action }
    },
  }
}

/** Fabrique d'entité pour un ennemi RL. */
function createRlEnemy(rl: RLBotStrategy) {
  return (id: string, position: Position): BotEntity => ({
    id,
    type: rlKey(rl.type),
    difficulty: 'Moyen',
    position: { ...position },
    stats: { speed: 1, hp: 1, damage: 1, range: 3 },
    abilities: ['none'],
    alive: true,
    direction: 'right',
  })
}

/** Une définition de registre à partir d'une politique RL. */
function rlDefinition(rl: RLBotStrategy): BotDefinition {
  return {
    type: rlKey(rl.type),
    create: createRlEnemy(rl),
    strategy: asBotStrategy(rl),
  }
}

/**
 * Les six politiques RL, indexées par leur clé de registre
 * (`rl-ghost`, `rl-bomber`...).
 *
 * C'est la SEULE liste des ennemis RL du projet : `RL_DEFINITIONS`
 * en dérive, et `BOT_REGISTRY` dérive de `RL_DEFINITIONS`. Un
 * second registre parallèle réintroduirait la question « lequel
 * fait foi ? », et permettrait à un ennemi d'exister dans les
 * tests sans exister en partie.
 */
export const RL_STRATEGIES: Readonly<Record<string, RLBotStrategy>> =
  Object.fromEntries(
    [
      RLGhostBotStrategy,
      RLTrackerBotStrategy,
      RLBomberBotStrategy,
      RLSprinterBotStrategy,
      RLGardienBotStrategy,
      RLSlimeBotStrategy,
    ].map((rl) => [rlKey(rl.type), rl]),
  )

/** Les six ennemis RL, prêts pour `BOT_REGISTRY`. */
export const RL_DEFINITIONS: readonly BotDefinition[] = Object.values(
  RL_STRATEGIES,
).map(rlDefinition)

/** Clés du mode RL, triées. */
export function rlRegistryKeys(): string[] {
  return Object.keys(RL_STRATEGIES).sort()
}

/**
 * Politique RL derrière une clé de registre, ou `null` si cette clé
 * ne désigne pas un ennemi RL. La clé est celle du registre partagé
 * (`rl-bomber`), pas le type de base (`bomber`) : une seule façon de
 * nommer un ennemi RL, celle que `BOT_REGISTRY` emploie.
 */
export function rlStrategyFor(key: string): RLBotStrategy | null {
  return RL_STRATEGIES[key] ?? null
}
