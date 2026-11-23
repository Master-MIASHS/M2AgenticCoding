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
  bomber: "orchestration à dépendances (BomberDeps) non implémentées",
  sprinter: "orchestration à dépendances (SprinterDeps, dont moveTowards) non implémentées",
  gardien: 'état propre (bouclier, cooldown) absent de BotEntity',
  slime: 'état propre (direction en vecteur) absent de BotEntity',
}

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
