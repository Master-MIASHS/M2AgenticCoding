/**
 * ============================================================
 * Registre des ennemis
 * ------------------------------------------------------------
 * Point d'entrée unique pour le Game Core : « donne-moi la
 * stratégie de ce type d'ennemi ». Le registre vivait auparavant
 * dans GhostBot.ts et ne connaissait que le Ghost, ce qui obligeait
 * tout appelant à importer un fichier de bot particulier pour
 * résoudre n'importe quel ennemi.
 *
 * ⚠️ ÉTAT RÉEL DE L'INTÉGRATION, à lire avant de s'en servir.
 *
 * Seuls Ghost et Tracker sont enregistrés, parce qu'eux seuls
 * respectent le contrat `BotStrategy` (`decide(state, monsterId)`
 * renvoyant une `BotAction`). Les 4 autres ennemis exposent des
 * formes incompatibles, et les adapter n'est PAS un détail :
 *
 *  - `bomberBot` et `sprinterBot` sont des orchestrations qui MUTENT
 *    leur entité et reçoivent tout leur comportement via
 *    `BomberDeps` / `SprinterDeps` — dépendances qu'aucun module
 *    n'implémente à ce jour. Tant que le Core ne les fournit pas,
 *    ces bots ne peuvent pas décider quoi que ce soit.
 *  - `gardienBot` et `slimeBot` travaillent sur leurs propres états
 *    (`GuardianState`, `SlimeState`) qui portent des champs absents
 *    de `BotEntity` : bouclier, cooldown, direction en vecteur. Les
 *    brancher demande que `BotEntity` porte un état par ennemi, ou
 *    que le Core modélise le bouclier.
 *
 * Autrement dit : l'intégration des 6 ennemis au Game Core ne tient
 * pas à ce fichier, mais à deux décisions qui appartiennent à
 * Core/Rules — modéliser les monstres dans `GameState`, et fournir
 * les dépendances déclarées. Ce registre est prêt à les accueillir
 * dès que ce sera le cas.
 * ============================================================
 */

import type { BotAbility, BotDefinition, BotEntity, BotStrategy, Difficulty } from '../../types/BotStrategy'
import type { Position } from '../../types/Position'
import { ENEMY_CONFIGS, type EnemyType } from '../characters/enemyConfig'
import { GHOST_DEFINITION } from './strategies/GhostBot'
import { TRACKER_DEFINITION } from './strategies/trackerBot'

/** Ennemis pilotables dès aujourd'hui, indexés par type. */
export const BOT_REGISTRY: Readonly<Record<string, BotDefinition>> = {
  [GHOST_DEFINITION.type]: GHOST_DEFINITION,
  [TRACKER_DEFINITION.type]: TRACKER_DEFINITION,
}

/**
 * Ennemis dont la fiche existe mais qui ne sont pas encore
 * enregistrables, avec la raison. Exporté pour que l'information
 * soit lisible par le code et pas seulement par un commentaire.
 */
export const BOTS_NOT_WIRED: Readonly<Record<string, string>> = {
  // Vide : les six ennemis sont jouables. Ghost et Tracker par le contrat
  // `BotStrategy`, les quatre autres par la voie orchestrée du pilote
  // (voir ORCHESTRATED_BOT_TYPES et src/bots/deps.ts).
}

/**
 * Ennemis jouables par la voie ORCHESTRÉE du pilote (src/bots/driver.ts),
 * et non par le contrat `BotStrategy`.
 *
 * Le Bomber et le Sprinter ne renvoient pas d'intention : leur
 * orchestration applique ses déplacements via `BomberDeps` /
 * `SprinterDeps`, désormais implémentées dans src/bots/deps.ts. Ils ne
 * figurent donc plus dans `BOTS_NOT_WIRED`, mais ils ne sont pas non plus
 * dans `BOT_REGISTRY` : ils n'ont pas la même forme.
 */
export const ORCHESTRATED_BOT_TYPES: readonly string[] = [
  'bomber',
  'sprinter',
  'gardien',
  'slime',
]

/** Types d'ennemis enregistrés, triés. */
export function registeredBotTypes(): string[] {
  return Object.keys(BOT_REGISTRY).sort()
}

/** Définition d'un ennemi, ou `null` s'il n'est pas enregistré. */
export function botDefinitionFor(type: string): BotDefinition | null {
  return BOT_REGISTRY[type] ?? null
}

/**
 * Stratégie d'un type d'ennemi.
 * @throws si le type n'est pas enregistré — un ennemi sans stratégie
 *         serait un bug de spawn, pas un cas à ignorer silencieusement.
 */
export function strategyFor(type: string): BotStrategy {
  const definition = BOT_REGISTRY[type]
  if (!definition) {
    const reason = BOTS_NOT_WIRED[type]
    throw new Error(
      reason
        ? `L'ennemi « ${type} » n'est pas encore branché : ${reason}.`
        : `Type d'ennemi inconnu : ${type}.`,
    )
  }
  return definition.strategy
}

/** Difficulté affichée des ennemis orchestrés (même table que leurs fiches). */
const ORCHESTRATED_DIFFICULTY: Readonly<Record<string, Difficulty>> = {
  slime: 'Facile',
  bomber: 'Moyen',
  gardien: 'Moyen',
  sprinter: 'Difficile',
}

/**
 * Entité d'un ennemi orchestré, construite depuis sa fiche
 * (src/characters/enemyConfig.ts). Le pilote ne lit que `id`, `type`,
 * `position` et `alive` : son état propre (mode, bouclier...) vit dans
 * la mémoire orchestrée, créée au premier tour.
 */
function createOrchestratedEntity(type: string, id: string, position: Position): BotEntity {
  const config = ENEMY_CONFIGS[type as EnemyType]
  const abilities: BotAbility[] = []
  if (config.abilities.canPlaceBomb) abilities.push('can_place_bomb')
  if (config.abilities.immuneToOwnExplosion) abilities.push('is_immune_to_own_explosion')
  if (config.abilities.canDestroyBlocks) abilities.push('can_destroy_blocks')
  return {
    id,
    type,
    difficulty: ORCHESTRATED_DIFFICULTY[type],
    position: { ...position },
    stats: {
      speed: config.speed,
      hp: config.health,
      damage: config.damage,
      ...(config.bombRange !== undefined ? { range: config.bombRange } : {}),
    },
    abilities: abilities.length > 0 ? abilities : ['none'],
    alive: true,
  }
}

/** Les six types d'ennemis que `spawnBot` sait créer. */
export function spawnableBotTypes(): string[] {
  return [...registeredBotTypes(), ...ORCHESTRATED_BOT_TYPES]
}

/**
 * Crée une entité ennemie du type demandé, par la voie contrat
 * (Ghost, Tracker) ou orchestrée (Bomber, Sprinter, Gardien, Slime).
 * @throws si le type est inconnu.
 */
export function spawnBot(type: string, id: string, position: Position): BotEntity {
  const definition = BOT_REGISTRY[type]
  if (!definition && ORCHESTRATED_BOT_TYPES.includes(type)) {
    return createOrchestratedEntity(type, id, position)
  }
  if (!definition) {
    const reason = BOTS_NOT_WIRED[type]
    throw new Error(
      reason
        ? `L'ennemi « ${type} » n'est pas encore branché : ${reason}.`
        : `Type d'ennemi inconnu : ${type}.`,
    )
  }
  return definition.create(id, position)
}
