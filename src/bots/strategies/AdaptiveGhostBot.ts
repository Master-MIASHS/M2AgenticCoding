/**
 * Adaptive AI — Ghost Adaptatif
 * ------------------------------------------------------------
 * Le même ennemi que GhostBot.ts, en mode adaptatif : le fantôme
 * ajuste son comportement en fonction du joueur, de son environnement
 * et de l'évolution de la partie.
 *
 * Comportement de base (GhostBot.ts) :
 *   - traque le joueur vivant le plus proche (`ghostChaseStep`) :
 *     droit au but en terrain dégagé, plus court chemin dès que le
 *     pas glouton est bloqué (mur plein, bombe, autre ennemi),
 *   - traverse les WALL_DESTRUCTIBLE (capacité
 *     can_pass_through_destructible_wall, honorée par le Core),
 *   - patrouille aléatoire si aucun joueur n'est vivant.
 *
 * Adaptations :
 *   G1 — Interception : si le joueur fuit en ligne droite
 *        (predictable, via l'observation partagée), le fantôme vise
 *        sa position PRÉDITE — lead proportionnel à la vitesse
 *        mesurée, horizon 2 ticks (le fantôme est lent) — au lieu
 *        de sa position actuelle.
 *   G2 — Contournement : la poursuite partagée vise cette position
 *        prédite (pas glouton vers elle si elle est injoignable).
 *        L'ancien repli BFS après 5 ticks de stagnation ne se
 *        déclenchait jamais en partie (le glouton oscillait, la
 *        distance redescendait un tick sur deux) : il est remplacé.
 *   G3 — Patrouille : sans joueur vivant, errance aléatoire
 *        (comportement de base conservé).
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
  createGhost,
  ghostChaseStep,
} from './GhostBot'
import { adaptiveKey } from '../rl/definitions'
import type { Position } from '../../../types/Position'
import {
  DIRECTION_OFFSETS,
  findNearestPlayer,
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

/* ============================================================
 * 1. BRAIN (mémoire privée du fantôme)
 * ============================================================ */

/**
 * Cerveau du fantôme adaptatif : observation du joueur. Le compteur de
 * blocage (repli BFS après 5 ticks de stagnation) a disparu : en partie,
 * le fantôme oscillait devant un mur sans jamais l'atteindre, et la
 * poursuite partagée (`ghostChaseStep`) contourne désormais d'emblée.
 */
export interface AdaptiveGhostBrain {
  player: AdaptiveMemory
}

/** Crée un brain de fantôme adaptatif. */
export function createAdaptiveGhostBrain(): AdaptiveGhostBrain {
  return {
    player: createAdaptiveMemory(),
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
 * La lecture d'état (findNearestPlayer, monsterById) et l'aléa
 * injecté (pickDirection) viennent de ../shared ; la poursuite
 * (ghostChaseStep) est celle de GhostBot.ts — plus de copies locales.
 * Même poursuite, même tie-breaking : sans historique d'observation,
 * l'adaptatif décide comme la base (non-régression).
 * ============================================================ */

/**
 * Décide la direction du fantôme adaptatif pour ce tick.
 *
 * - mort / introuvable → 'none' ;
 * - G3 : pas de joueur vivant → pas aléatoire ('none' si aucune case
 *   franchissable) ;
 * - sinon → poursuite du Ghost (`ghostChaseStep`) vers la visée
 *   (G1 : prédite si le joueur fuit en ligne droite) : pas glouton en
 *   terrain dégagé, plus court chemin dès qu'il est bloqué (G2).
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

  const targetRef = findNearestPlayer(state, monster.position)
  const target = targetRef ? targetRef.position : null

  // G3 : pas de joueur vivant → patrouille aléatoire (comme la base,
  // aléa injecté).
  if (!target) {
    const walkable = DIRECTION_OFFSETS.filter(({ dx, dy }) =>
      canMonsterEnterTile(
        state.map,
        { x: monster.position.x + dx, y: monster.position.y + dy },
        monster,
      )
    )
    return { monsterId, direction: pickDirection(walkable.map((w) => w.dir), random) }
  }

  // G1 : viser la position prédite si le joueur fuit en ligne droite
  // (lead ∝ vitesse mesurée, horizon 2 ticks : le fantôme est lent).
  const obs = observePlayer(brain.player, target, monster.position)
  const aim = predictPosition(target, obs.dominantDirection, predictLead(obs, 2))

  // G2 : même poursuite que la base (`ghostChaseStep`) — droit au but en
  // terrain dégagé, plus court chemin dès que le pas glouton est bloqué.
  // Une visée prédite hors carte ou dans un mur est injoignable :
  // `ghostChaseStep` retombe alors sur le pas glouton vers elle, ce qui
  // garde l'interception (le fantôme se porte DEVANT le joueur).
  return { monsterId, direction: ghostChaseStep(state, monster, aim) }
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
