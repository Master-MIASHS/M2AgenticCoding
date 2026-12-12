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
 * ── État de l'intégration ────────────────────────────────────
 *
 * Les six ennemis sont jouables, par deux voies qui n'ont pas la
 * même forme :
 *
 *  - Ghost et Tracker respectent le contrat `BotStrategy`
 *    (`decide(state, monsterId)` → `BotAction`) et figurent donc
 *    dans ce registre : la version de base sous clés nues, la
 *    version adaptative (#198) sous clés `adaptive-*`, et les six
 *    ennemis RL (#243) sous clés `rl-*`.
 *  - Bomber, Sprinter, Gardien et Slime passent par la voie
 *    ORCHESTRÉE du pilote : ils mutent leur entité et reçoivent
 *    leur comportement par dépendances (src/bots/deps.ts), ou
 *    travaillent sur un état propre (bouclier, cap en vecteur) que
 *    `BotEntity` ne porte pas. Voir `ORCHESTRATED_BOT_TYPES`. Leurs
 *    versions adaptatives (#198) n'y figurent pas non plus, mais
 *    `spawnBot` les crée sous leur clé `adaptive-*` (voir
 *    `ADAPTIVE_ORCHESTRATED_BOT_TYPES`) ; le pilote les reconnaît à
 *    cette clé et choisit la version (voir src/bots/deps.ts).
 *
 * Dans les deux cas, l'appelant ne voit qu'un point d'entrée :
 * `stepEnemies` (src/bots/driver.ts).
 *
 * ============================================================
 */

import type { BotAbility, BotDefinition, BotEntity, BotStrategy, Difficulty } from '../../types/BotStrategy'
import type { Position } from '../../types/Position'
import { ENEMY_CONFIGS, type EnemyType } from '../characters/enemyConfig'
import { GHOST_DEFINITION } from './strategies/GhostBot'
import { TRACKER_DEFINITION } from './strategies/trackerBot'
import { ADAPTIVE_GHOST_DEFINITION } from './strategies/AdaptiveGhostBot'
import { ADAPTIVE_TRACKER_DEFINITION } from './strategies/AdaptiveTrackerBot'
import { RL_DEFINITIONS, adaptiveKey, baseTypeOf, isAdaptiveKey, rlKey } from './rl/definitions'

/**
 * Ennemis pilotables dès aujourd'hui, indexés par type.
 *
 * Chaque ennemi peut exister dans plusieurs modes, chacun avec sa
 * clé : le registre n'a qu'une case par type, et le projet a
 * plusieurs comportements pour un même `ghost` — base, adaptatif
 * (#198), RL (#243). Remplacer la case ferait gagner le dernier
 * fusionné et rendrait les autres inatteignables : les clés
 * préfixées évitent ça sans toucher aux entrées des autres équipes,
 * et traduisent dans le code les modes de jeu décrits en #154 et
 * #155.
 *
 * La version adaptative est un sur-ensemble strict du comportement
 * de base (sans historique d'observation, elle se comporte comme la
 * base), et sa création d'entité attache le brain d'observation.
 */
export const BOT_REGISTRY: Readonly<Record<string, BotDefinition>> = {
  // Mode normal : clés nues.
  [GHOST_DEFINITION.type]: GHOST_DEFINITION,
  [TRACKER_DEFINITION.type]: TRACKER_DEFINITION,
  // Mode adaptatif (#198) : clés préfixées `adaptive-`.
  [ADAPTIVE_GHOST_DEFINITION.type]: ADAPTIVE_GHOST_DEFINITION,
  [ADAPTIVE_TRACKER_DEFINITION.type]: ADAPTIVE_TRACKER_DEFINITION,
  // Mode RL (#243) : clés préfixées `rl-`.
  ...Object.fromEntries(RL_DEFINITIONS.map((d) => [d.type, d])),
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
 * La liste porte les types de base. Chacun a aussi sa version
 * adaptative (#198), sous sa clé `adaptive-*` : le pilote résout la
 * clé avec `baseTypeOf`, y reconnaît l'un de ces quatre, et choisit
 * la version en conséquence — le brain d'observation des versions
 * adaptatives est créé par le pilote dans le magasin orchestré
 * (src/bots/deps.ts) au premier tick, jamais dans le GameState.
 */
export const ORCHESTRATED_BOT_TYPES: readonly string[] = [
  'bomber',
  'sprinter',
  'gardien',
  'slime',
]

/**
 * Versions adaptatives (#198) des ennemis orchestrés, sous leur clé
 * `adaptive-*`. Comme leur version de base, elles n'ont pas de
 * définition dans `BOT_REGISTRY` : `spawnBot` construit leur entité
 * depuis la fiche du type de base et pose `variant: 'adaptative'` ;
 * le brain d'observation, lui, est créé par le pilote (src/bots/deps.ts).
 */
export const ADAPTIVE_ORCHESTRATED_BOT_TYPES: readonly string[] =
  ORCHESTRATED_BOT_TYPES.map(adaptiveKey)

/** Les six types d'ennemis de base (sans préfixe de mode). */
export type BaseEnemyType = EnemyType

/** Modes d'ennemis proposés au Lobby : base, adaptatif (#154), RL (#155). */
export type EnemyMode = 'base' | 'adaptive' | 'rl'

/** Les six types de base, dans l'ordre de la fiche des ennemis. */
export const BASE_ENEMY_TYPES: readonly BaseEnemyType[] = Object.keys(
  ENEMY_CONFIGS,
) as BaseEnemyType[]

/** Les trois modes d'ennemis. */
export const ENEMY_MODES: readonly EnemyMode[] = ['base', 'adaptive', 'rl']

/**
 * Clé de registre à passer à `spawnBot` pour un type de base dans un
 * mode donné : `ghost` / `adaptive-ghost` / `rl-ghost`. Fonction pure,
 * point unique de traduction mode → clé pour l'application.
 */
export function enemyTypeFor(base: BaseEnemyType, mode: EnemyMode): string {
  if (mode === 'adaptive') return adaptiveKey(base)
  if (mode === 'rl') return rlKey(base)
  return base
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
 * Difficulté affichée des ennemis orchestrés. Valeurs de la fiche de design
 * (#15) — mêmes niveaux que les commentaires d'`ENEMY_CONFIGS` (Characters) :
 * Slime « Facile », Bomber et Gardien « Moyen », Sprinter « Difficile ». Si la
 * fiche évolue, mettre à jour ici et dans `ENEMY_CONFIGS` ensemble.
 */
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
  // `adaptive-bomber` reprend la fiche et la difficulté de `bomber`.
  const base = baseTypeOf(type)
  const config = ENEMY_CONFIGS[base as EnemyType]
  const abilities: BotAbility[] = []
  if (config.abilities.canPlaceBomb) abilities.push('can_place_bomb')
  if (config.abilities.immuneToOwnExplosion) abilities.push('is_immune_to_own_explosion')
  if (config.abilities.canDestroyBlocks) abilities.push('can_destroy_blocks')
  return {
    id,
    type,
    difficulty: ORCHESTRATED_DIFFICULTY[base],
    position: { ...position },
    stats: {
      speed: config.speed,
      hp: config.health,
      damage: config.damage,
      ...(config.bombRange !== undefined ? { range: config.bombRange } : {}),
    },
    abilities: abilities.length > 0 ? abilities : ['none'],
    alive: true,
    ...(isAdaptiveKey(type) ? { variant: 'adaptative' as const } : {}),
  }
}

/**
 * Tous les types d'ennemis que `spawnBot` sait créer : les six types
 * dans chacun des trois modes (base, `adaptive-*`, `rl-*`).
 */
export function spawnableBotTypes(): string[] {
  return [...registeredBotTypes(), ...ORCHESTRATED_BOT_TYPES, ...ADAPTIVE_ORCHESTRATED_BOT_TYPES]
}

/**
 * Crée une entité ennemie du type demandé, par la voie contrat
 * (Ghost, Tracker, et les six RL) ou orchestrée (Bomber, Sprinter,
 * Gardien, Slime, et leurs versions `adaptive-*`).
 * @throws si le type est inconnu.
 */
export function spawnBot(type: string, id: string, position: Position): BotEntity {
  const definition = BOT_REGISTRY[type]
  if (
    !definition &&
    (ORCHESTRATED_BOT_TYPES.includes(type) || ADAPTIVE_ORCHESTRATED_BOT_TYPES.includes(type))
  ) {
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
