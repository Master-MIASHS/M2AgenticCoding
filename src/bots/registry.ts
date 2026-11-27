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
 * Les six ennemis sont jouables, par deux voies :
 *
 *  - `BOT_REGISTRY` ici : Ghost et Tracker, via le contrat
 *    `BotStrategy` (`decide(state, monsterId)` renvoyant une
 *    `BotAction`). Ils sont exposés dans leur version ADAPTATIVE —
 *    sur-ensemble strict du comportement de base, la création
 *    d'entité attache le brain d'observation.
 *  - `ORCHESTRATED_BOT_TYPES` : Bomber, Sprinter, Gardien et Slime,
 *    par la voie orchestrée du pilote (src/bots/driver.ts), dans leur
 *    version ADAPTATIVE. Ils ne renvoient pas d'intention : leur
 *    orchestration applique ses déplacements via leurs deps
 *    (src/bots/deps.ts) et porte son état propre — mode, bouclier, cap
 *    et brain d'observation — dans la mémoire du pilote.
 * ============================================================
 */

import type { BotDefinition, BotEntity, BotStrategy } from '../../types/BotStrategy'
import type { Position } from '../../types/Position'
import { ADAPTIVE_GHOST_DEFINITION } from './strategies/AdaptiveGhostBot'
import { ADAPTIVE_TRACKER_DEFINITION } from './strategies/AdaptiveTrackerBot'

/**
 * Ennemis pilotables dès aujourd'hui, indexés par type.
 *
 * Ghost et Tracker sont exposés dans leur version ADAPTATIVE : c'est
 * un sur-ensemble strict du comportement de base (sans historique
 * d'observation, ils se comportent comme les bots de base), et la
 * création d'entité attache le brain d'observation. Les définitions
 * de base (GHOST_DEFINITION / TRACKER_DEFINITION) restent
 * disponibles dans leurs fichiers pour les tests ou un éventuel
 * mode « classique ».
 */
export const BOT_REGISTRY: Readonly<Record<string, BotDefinition>> = {
  [ADAPTIVE_GHOST_DEFINITION.type]: ADAPTIVE_GHOST_DEFINITION,
  [ADAPTIVE_TRACKER_DEFINITION.type]: ADAPTIVE_TRACKER_DEFINITION,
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
 *
 * Les quatre sont exposés dans leur version ADAPTATIVE : le pilote crée
 * leur brain d'observation dans le magasin orchestré (src/bots/deps.ts)
 * au premier tick — jamais dans le GameState.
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

/**
 * Crée une entité ennemie du type demandé.
 * @throws si le type n'est pas enregistré.
 */
export function spawnBot(type: string, id: string, position: Position): BotEntity {
  const definition = BOT_REGISTRY[type]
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
