/**
 * Adaptive AI — Ghost Adaptatif
 * ------------------------------------------------------------
 * Le même ennemi que GhostBot.ts, en mode adaptatif : le fantôme
 * ajuste son comportement en fonction du joueur, de son environnement
 * et de l'évolution de la partie.
 *
 * Comportement de base (GhostBot.ts) :
 *   - traque le joueur vivant le plus proche en glouton (la case
 *     franchissable qui minimise la distance de Manhattan),
 *   - traverse les WALL_DESTRUCTIBLE (capacité
 *     can_pass_through_destructible_wall),
 *   - patrouille aléatoire si aucun joueur n'est vivant.
 *
 * Adaptations :
 *   G1 — Interception : si le joueur fuit en ligne droite
 *        (predictable, via l'observation partagée), le fantôme vise
 *        sa position PRÉDITE — lead proportionnel à la vitesse
 *        mesurée, horizon 2 ticks (le fantôme est lent) — au lieu
 *        de sa position actuelle.
 *   G2 — Repli BFS : si le pas glouton ne rapproche plus de la
 *        visée depuis BLOCKED_TICKS_FOR_BFS ticks consécutifs (mur
 *        devant, angle mort), le fantôme calcule un vrai plus court
 *        chemin (BFS, murs contournés — les murs destructibles
 *        restent traversables grâce à la capacité).
 *   G3 — Patrouille : sans joueur vivant, errance aléatoire
 *        (comportement de base conservé) et remise à zéro du
 *        compteur de blocage.
 *
 * Contrat (même que GhostBot.ts) : `decide(state, monsterId)` ne
 * retourne que la direction — l'avance, la collision et la mort sont
 * gérées par le Core / le contrôleur. Le brain d'observation est créé
 * avec l'entité (`AdaptiveGhostMonster.brain`, via
 * `createAdaptiveGhost`) ; en partie, le pilote (src/bots/driver.ts)
 * en garde un exemplaire dans sa mémoire `EnemyMemory` et l'attache à
 * la vue — jamais de référence partagée avec le `GameState`, que le
 * Core traite comme immuable. `decideAdaptiveGhostAction` accepte
 * aussi un brain fourni par l'appelant (pratique pour les tests).
 *
 * Les stats et la création du monstre relèvent de l'équipe
 * Characters — ce fichier n'en définit aucune.
 *
 * Aucune dépendance Phaser / Svelte.
 */

import type { BotDefinition, BotRandom, BotStrategy } from '../../../types/BotStrategy'
import type { GameState, Monster, MonsterAction } from './GhostBot'
import {
  GHOST_DEFINITION,
  GHOST_TYPE,
  canMonsterEnterTile,
  canPassThroughDestructibleWalls,
  createGhost,
} from './GhostBot'
import { adaptiveKey } from '../rl/definitions'
import type { Position } from '../../../types/Position'
import { isInBounds } from '../../core/rules'
import {
  DIRECTION_OFFSETS,
  firstStepTowards,
  findNearestPlayer,
  manhattan,
  monsterById,
  pickDirection,
} from '../shared'
import {
  createAdaptiveMemory,
  observePlayer,
  predictLead,
  predictPosition,
  type AdaptiveMemory,
} from './adaptive/observation'

/** Ticks consécutifs sans progrès du glouton avant de basculer en BFS. */
const BLOCKED_TICKS_FOR_BFS = 5

/* ============================================================
 * 1. BRAIN (mémoire privée du fantôme)
 * ============================================================ */

/** Cerveau du fantôme adaptatif : observation du joueur + suivi de blocage. */
export interface AdaptiveGhostBrain {
  player: AdaptiveMemory
  /** Ticks consécutifs où le pas glouton ne rapprochait pas de la visée. */
  blockedTicks: number
}

/** Crée un brain de fantôme adaptatif. */
export function createAdaptiveGhostBrain(): AdaptiveGhostBrain {
  return {
    player: createAdaptiveMemory(),
    blockedTicks: 0,
  }
}

/**
 * Type du Ghost adaptatif dans le registre partagé : le Ghost de base
 * garde `ghost`, la version adaptative (#198) porte son préfixe
 * `adaptive-` (voir src/bots/rl/definitions.ts).
 */
export const ADAPTIVE_GHOST_TYPE = adaptiveKey(GHOST_TYPE)

/** Ghost adaptatif : un Ghost qui porte son brain (créé avec l'entité). */
export interface AdaptiveGhostMonster extends Monster {
  brain: AdaptiveGhostBrain
  /** Marqueur de la version adaptative (#256), miroir de `BotEntity.variant`. */
  variant: 'adaptative'
}

/** Fabrique un Ghost adaptatif : entité de base + brain, type préfixé. */
export function createAdaptiveGhost(
  id: string,
  position: Position,
): AdaptiveGhostMonster {
  return {
    ...createGhost(id, position),
    type: ADAPTIVE_GHOST_TYPE,
    brain: createAdaptiveGhostBrain(),
    // #256 : marque la version adaptative (champ optionnel sur BotEntity,
    // absent sur les bots de base) — c'est ce que lit le rendu (#250).
    variant: 'adaptative',
  }
}

/* ============================================================
 * 2. DÉCISION
 * ------------------------------------------------------------
 * La géométrie (manhattan), la lecture d'état
 * (findNearestPlayer, monsterById), l'aléa injecté (pickDirection)
 * et le BFS de repli (firstStepTowards) viennent de ../shared, la
 * vérification de bord (isInBounds) du Core — plus de copies locales.
 *
 * L'ordre des directions est celui de DIRECTION_OFFSETS, identique à
 * GhostBot.ts : le tie-breaking du glouton est donc le même que la
 * base (non-régression sans historique d'observation).
 * ============================================================ */

/**
 * Décide la direction du fantôme adaptatif pour ce tick.
 *
 * - mort / introuvable → 'none' ;
 * - aucune case franchissable → 'none' ;
 * - G3 : pas de joueur vivant → pas aléatoire ;
 * - sinon → pas glouton vers la visée (G1 : prédite si le joueur
 *   fuit en ligne droite), avec repli BFS après
 *   BLOCKED_TICKS_FOR_BFS ticks de stagnation (G2).
 */
export function decideAdaptiveGhostAction(
  brain: AdaptiveGhostBrain,
  state: GameState,
  monsterId: string,
  random: BotRandom = Math.random,
): MonsterAction {
  const monster = monsterById(state, monsterId)
  if (!monster || !monster.alive) {
    return { monsterId, direction: 'none' }
  }

  const walkable = DIRECTION_OFFSETS.filter(({ dx, dy }) =>
    canMonsterEnterTile(
      state.map,
      { x: monster.position.x + dx, y: monster.position.y + dy },
      monster,
    )
  )

  if (walkable.length === 0) {
    return { monsterId, direction: 'none' }
  }

  const targetRef = findNearestPlayer(state, monster.position)
  const target = targetRef ? targetRef.position : null

  // G3 : pas de joueur vivant → patrouille aléatoire (comme la base,
  // aléa injecté).
  if (!target) {
    brain.blockedTicks = 0
    return { monsterId, direction: pickDirection(walkable.map((w) => w.dir), random) }
  }

  // G1 : viser la position prédite si le joueur fuit en ligne droite
  // (lead ∝ vitesse mesurée, horizon 2 ticks : le fantôme est lent).
  const obs = observePlayer(brain.player, target, monster.position)
  const aim = predictPosition(target, obs.dominantDirection, predictLead(obs, 2))

  // Glouton : la case franchissable qui rapproche le plus de la visée
  // (premier candidat gagne les égalités, comme la base).
  let best: (typeof DIRECTION_OFFSETS)[number] | null = null
  let bestDist = Infinity
  for (const candidate of walkable) {
    const next = {
      x: monster.position.x + candidate.dx,
      y: monster.position.y + candidate.dy,
    }
    const d = manhattan(next, aim)
    if (d < bestDist) {
      best = candidate
      bestDist = d
    }
  }
  if (!best) {
    return { monsterId, direction: 'none' }
  }
  const next = { x: monster.position.x + best.dx, y: monster.position.y + best.dy }

  // G2 : le glouton stagne-t-il depuis trop longtemps ?
  if (manhattan(next, aim) < manhattan(monster.position, aim)) {
    brain.blockedTicks = 0
  } else {
    brain.blockedTicks++
  }

  if (brain.blockedTicks >= BLOCKED_TICKS_FOR_BFS) {
    // La visée prédictive peut être hors carte ou dans un mur :
    // dans ce cas, le BFS vise la position réelle du joueur.
    const bfsTarget =
      isInBounds(state.map, aim) && canMonsterEnterTile(state.map, aim, monster)
        ? aim
        : target
    // Le BFS partagé contourne les WALL ; les WALL_DESTRUCTIBLE restent
    // traversables si le fantôme a la capacité (option explicite).
    const bfsStep = firstStepTowards(state.map, monster.position, bfsTarget, {
      passThroughDestructible: canPassThroughDestructibleWalls(monster),
    })
    brain.blockedTicks = 0
    if (bfsStep !== null) {
      return { monsterId, direction: bfsStep }
    }
  }

  return { monsterId, direction: best.dir }
}

/* ============================================================
 * 3. STRATÉGIE « PLUG-AND-PLAY »
 * ------------------------------------------------------------
 * Plus de Map au niveau du module : la mémoire vive dans la mémoire
 * du pilote (EnemyMemory.adaptiveBrains) en partie, ou dans le brain
 * fourni par l'appelant en usage direct — une partie terminée ne
 * laisse pas de mémoire pour la suivante, et les tests n'ont plus
 * d'état partagé entre eux. À enregistrer dans le registre à la place
 * de GhostBotStrategy (voir ADAPTIVE_GHOST_DEFINITION).
 * ============================================================ */

export const AdaptiveGhostBotStrategy: BotStrategy = {
  decide(
    state: GameState,
    monsterId: string,
    random: BotRandom = Math.random,
  ): MonsterAction {
    const monster = monsterById(state, monsterId)
    if (!monster || !monster.alive) {
      return { monsterId, direction: 'none' }
    }

    // En partie, le pilote attache le brain à la vue (voir
    // EnemyMemory.adaptiveBrains) ; ce rattrapage couvre les usages
    // directs de la stratégie (tests, visualiseur) sur des entités
    // créées en dehors de la fabrique.
    const adaptive = monster as AdaptiveGhostMonster
    if (!adaptive.brain) {
      adaptive.brain = createAdaptiveGhostBrain()
    }

    return decideAdaptiveGhostAction(adaptive.brain, state, monsterId, random)
  },
}

/**
 * Définition du Ghost adaptatif pour le registre partagé
 * (src/bots/registry.ts) : exposée sous la clé `adaptive-ghost`, la
 * clé `ghost` restant celle du Ghost de base. Mêmes stats, la création
 * attache le brain à l'entité et la stratégie est adaptative — sans
 * historique d'observation, le comportement est celui de la base.
 */
export const ADAPTIVE_GHOST_DEFINITION: BotDefinition = {
  ...GHOST_DEFINITION,
  type: ADAPTIVE_GHOST_TYPE,
  create: createAdaptiveGhost,
  strategy: AdaptiveGhostBotStrategy,
}
