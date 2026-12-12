/**
 * ============================================================
 * Les six ennemis RL, au format du registre partagé
 * ------------------------------------------------------------
 * Chaque bot RL est exposé sous une clé PRÉFIXÉE : `rl-ghost`,
 * `rl-tracker`, etc. Le mode adaptatif (#198) a sa propre famille
 * de clés (`adaptive-ghost`, `adaptive-tracker`) : les deux
 * préfixes cohabitent ici, et `baseTypeOf` les résout tous deux.
 *
 * ── Pourquoi des clés distinctes ──────────────────────────────
 *
 * `BOT_REGISTRY` est indexé par type d'ennemi, et il n'y a qu'une
 * case par type. Or le projet a trois comportements pour un même
 * `ghost` : celui de base, l'adaptatif (#198) et le RL. Chacun en
 * remplaçant la case, le dernier fusionné gagnerait et les deux
 * autres deviendraient inatteignables.
 *
 * Chaque mode non de base porte donc son préfixe de clé : `adaptive-*`
 * pour le mode #154, `rl-*` pour le mode #155 — introduits dans le
 * code sans mécanisme nouveau à inventer et sans toucher aux entrées
 * des autres équipes. `baseTypeOf` est le point de résolution unique :
 * quelle que soit la clé, il ramène son type de base, et c'est lui que
 * le pilote (src/bots/driver.ts) et le magasin orchestré
 * (src/bots/deps.ts) consultent pour choisir la version.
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

/** Préfixe des clés du mode adaptatif (#198) dans le registre partagé. */
export const ADAPTIVE_KEY_PREFIX = 'adaptive-'

/** Tous les préfixes de mode, dans l'ordre où on les reconnaît. */
const MODE_KEY_PREFIXES: readonly string[] = [RL_KEY_PREFIX, ADAPTIVE_KEY_PREFIX]

/** Clé de registre d'un ennemi RL, à partir de son type de base. */
export function rlKey(baseType: string): string {
  return `${RL_KEY_PREFIX}${baseType}`
}

/** Clé de registre d'un ennemi adaptatif, à partir de son type de base. */
export function adaptiveKey(baseType: string): string {
  return `${ADAPTIVE_KEY_PREFIX}${baseType}`
}

/** Vrai si cette clé désigne un ennemi du mode RL. */
export function isRlKey(key: string): boolean {
  return key.startsWith(RL_KEY_PREFIX)
}

/** Vrai si cette clé désigne un ennemi du mode adaptatif (#198). */
export function isAdaptiveKey(key: string): boolean {
  return key.startsWith(ADAPTIVE_KEY_PREFIX)
}

/**
 * Type de base d'une clé du registre, quel que soit son mode.
 *
 * `rl-ghost` → `ghost`, `adaptive-ghost` → `ghost`, `ghost` →
 * `ghost`. Un type de base n'est jamais préfixé, donc le premier
 * préfixe qui matche fait foi ; sans aucun, la clé est déjà un
 * type de base et elle est renvoyée telle quelle.
 */
export function baseTypeOf(key: string): string {
  for (const prefix of MODE_KEY_PREFIXES) {
    if (key.startsWith(prefix)) return key.slice(prefix.length)
  }
  return key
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

/** Fabrique d'entité pour un ennemi RL, marquée `variant: 'rl'`. */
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
    // Marqueur lu par le rendu pour distinguer le mode RL (#250, #256).
    variant: 'rl',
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
