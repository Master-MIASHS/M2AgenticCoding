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
 * gérées par le Core / le contrôleur. Le brain est porté par l'entité
 * (`AdaptiveGhostMonster.brain`, créé par `createAdaptiveGhost`) —
 * aucun état global ; `decideAdaptiveGhostAction` accepte aussi un
 * brain fourni par l'appelant (pratique pour les tests).
 *
 * Les stats et la création du monstre relèvent de l'équipe
 * Characters — ce fichier n'en définit aucune.
 *
 * Aucune dépendance Phaser / Svelte.
 */

import type { BotDefinition, BotRandom, BotStrategy } from '../../../types/BotStrategy'
import type {
  Direction,
  GameState,
  Monster,
  MonsterAction,
} from './GhostBot'
import { GHOST_DEFINITION, canMonsterEnterTile, createGhost } from './GhostBot'
import type { GameMap } from '../../../types/Map'
import type { Position } from '../../../types/Position'
import {
  DIRECTION_OFFSETS,
  findNearestPlayer,
  isInsideMap,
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

/** Ghost adaptatif : un Ghost qui porte son brain (créé avec l'entité). */
export interface AdaptiveGhostMonster extends Monster {
  brain: AdaptiveGhostBrain
}

/** Fabrique un Ghost adaptatif : entité de base + brain. */
export function createAdaptiveGhost(
  id: string,
  position: Position,
): AdaptiveGhostMonster {
  return { ...createGhost(id, position), brain: createAdaptiveGhostBrain() }
}

/* ============================================================
 * 2. AIDES LOCALES
 * ============================================================
 * La géométrie (manhattan, isInsideMap), la lecture d'état
 * (findNearestPlayer, monsterById) et l'aléa injecté (pickDirection)
 * viennent de ../shared — plus de copies locales.
 *
 * L'ordre des directions est celui de DIRECTION_OFFSETS, identique à
 * GhostBot.ts : le tie-breaking du glouton est donc le même que la
 * base (non-régression sans historique d'observation).
 * ============================================================ */

/**
 * Premier pas d'un plus court chemin de `from` vers `target` pour un
 * Ghost : les WALL sont contournés, les WALL_DESTRUCTIBLE sont
 * traversés (capacité du fantôme, via canMonsterEnterTile).
 *
 * Adapté du BFS de trackerBot.ts (qui n'y est pas exporté) ; le
 * franchissable diffère — le Tracker ne traverse aucun mur.
 *
 * @returns la direction du premier pas, ou null si `target` est
 *          injoignable.
 */
function findGhostPathDirection(
  map: GameMap,
  from: Position,
  target: Position,
  monster: Monster,
): Direction | null {
  if (from.x === target.x && from.y === target.y) return 'none'

  const key = (p: Position) => `${p.x},${p.y}`
  const seen = new Set<string>([key(from)])
  const queue: { pos: Position; first: Direction }[] = []

  // Amorce : chaque voisin accessible porte la direction du premier pas.
  for (const { dir, dx, dy } of DIRECTION_OFFSETS) {
    const next = { x: from.x + dx, y: from.y + dy }
    if (!canMonsterEnterTile(map, next, monster)) continue
    if (next.x === target.x && next.y === target.y) return dir
    seen.add(key(next))
    queue.push({ pos: next, first: dir })
  }

  while (queue.length > 0) {
    const current = queue.shift()!
    for (const { dx, dy } of DIRECTION_OFFSETS) {
      const next = { x: current.pos.x + dx, y: current.pos.y + dy }
      if (!canMonsterEnterTile(map, next, monster)) continue
      if (next.x === target.x && next.y === target.y) return current.first
      const k = key(next)
      if (seen.has(k)) continue
      seen.add(k)
      queue.push({ pos: next, first: current.first })
    }
  }

  return null
}

/* ============================================================
 * 3. DÉCISION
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
      isInsideMap(state.map, aim) && canMonsterEnterTile(state.map, aim, monster)
        ? aim
        : target
    const bfsStep = findGhostPathDirection(
      state.map,
      monster.position,
      bfsTarget,
      monster,
    )
    brain.blockedTicks = 0
    if (bfsStep !== null) {
      return { monsterId, direction: bfsStep }
    }
  }

  return { monsterId, direction: best.dir }
}

/* ============================================================
 * 4. STRATÉGIE « PLUG-AND-PLAY »
 * ------------------------------------------------------------
 * Le brain est porté par l'entité (voir AdaptiveGhostMonster) :
 * plus de Map au niveau du module — une partie terminée ne laisse
 * pas de mémoire pour la suivante, et les tests n'ont plus d'état
 * partagé entre eux. À enregistrer dans le registre à la place de
 * GhostBotStrategy (voir ADAPTIVE_GHOST_DEFINITION).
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

    // Le brain est normalement créé avec l'entité
    // (createAdaptiveGhost) ; ce rattrapage couvre les entités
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
 * (src/bots/registry.ts) : même type et stats que le Ghost de base,
 * la création attache le brain à l'entité et la stratégie est
 * adaptative — sans historique d'observation, le comportement est
 * celui de la base.
 */
export const ADAPTIVE_GHOST_DEFINITION: BotDefinition = {
  ...GHOST_DEFINITION,
  create: createAdaptiveGhost,
  strategy: AdaptiveGhostBotStrategy,
}
