/**
 * Adaptive AI — Tracker Adaptatif
 * ------------------------------------------------------------
 * Le même ennemi que trackerBot.ts, en mode adaptatif : le traqueur
 * ajuste son comportement en fonction du joueur, de son environnement
 * et de l'évolution de la partie.
 *
 * Comportement de base (trackerBot.ts) :
 *   - traque le joueur vivant le plus proche via un BFS (plus court
 *     chemin, murs contournés — le Tracker ne traverse aucun mur),
 *   - boost de vitesse fixe (1.5) sous SPEED_BOOST_THRESHOLD (4),
 *   - attend (direction 'none') si le joueur est injoignable,
 *   - patrouille aléatoire si aucun joueur n'est vivant.
 *
 * Adaptations :
 *   T1 — Boost dynamique : le boost s'adapte au profil du joueur
 *        observé (vitesse / camp sur la fenêtre glissante) :
 *          - joueur rapide (speed ≥ FAST_PLAYER_SPEED) → boost 1.75
 *            dès distance ≤ BOOST_THRESHOLD_FAST (6) — il faut le
 *            rattraper de loin ;
 *          - joueur lent ou campé → boost 1.5 seulement sous
 *            BOOST_THRESHOLD_SLOW (2) — il ne s'enfuit pas, inutile
 *            de foncer de loin ;
 *          - sinon → comportement de base (boost 1.5 sous 4).
 *   T2 — Vise la prédiction : si le joueur fuit en ligne droite
 *        (predictable), le BFS vise sa position PRÉDITE — lead
 *        proportionnel à la vitesse mesurée, horizon 1 tick
 *        (le traqueur est rapide) — au lieu de sa position actuelle.
 *   T3 — Jamais d'attente : si le joueur est injoignable par BFS
 *        (couloir bloqué), le Tracker prend le meilleur pas glouton
 *        qui le rapproche au lieu d'attendre — il se positionne et
 *        retente à chaque tick.
 *
 * Contrat (même que trackerBot.ts) : `decide(state, monsterId)`
 * retourne direction + speed — l'avance, la collision et la mort
 * sont gérées par le Core / le contrôleur. Le brain est porté par
 * l'entité (`AdaptiveTrackerMonster.brain`, créé par
 * `createAdaptiveTracker`) — aucun état global ;
 * `decideAdaptiveTrackerAction` accepte aussi un brain fourni par
 * l'appelant (pratique pour les tests).
 *
 * Les stats et la création du monstre relèvent de l'équipe
 * Characters — ce fichier n'en définit aucune.
 *
 * Aucune dépendance Phaser / Svelte.
 */

import type {
  BotDefinition,
  BotDirection,
  BotGameState,
  BotRandom,
  BotStrategy,
} from '../../../types/BotStrategy'
import type { Direction } from '../../../types/Direction'
import type { GameMap } from '../../../types/Map'
import type { Position } from '../../../types/Position'
import type { TrackerAction, TrackerEntity } from './trackerBot'
import { TRACKER_DEFINITION, createTracker } from './trackerBot'
import {
  canEnterTile,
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
  FAST_PLAYER_SPEED,
  type AdaptiveMemory,
  type PlayerObservation,
} from './adaptive/observation'

/* ============================================================
 * 1. TYPES
 * ------------------------------------------------------------
 * Tout vient du contrat partagé : l'état est `BotGameState` (le
 * tracker de base l'utilise déjà via un alias non exporté — ici on
 * importe le type directement, plus de redéclaration locale).
 * ============================================================ */

type GameState = BotGameState

/* ============================================================
 * 2. CONSTANTES DE COMPORTEMENT
 * ============================================================ */

const SPEED_NORMAL = 1.0
const SPEED_BOOST = 1.5
/** Boost renforcé contre un joueur rapide (T1). */
const SPEED_BOOST_FAST = 1.75

/** Distance sous laquelle on booste, selon le profil du joueur (T1). */
const BOOST_THRESHOLD_FAST = 6
const BOOST_THRESHOLD_BASE = 4
const BOOST_THRESHOLD_SLOW = 2

/** Vitesse (cases/tick) sous laquelle le joueur est considéré « lent ». */
const SLOW_PLAYER_SPEED = 0.25

/* ============================================================
 * 3. BRAIN (mémoire privée du traqueur)
 * ============================================================ */

/** Cerveau du traqueur adaptatif : mémoire d'observation du joueur. */
export interface AdaptiveTrackerBrain {
  player: AdaptiveMemory
}

/** Crée un brain de traqueur adaptatif. */
export function createAdaptiveTrackerBrain(): AdaptiveTrackerBrain {
  return { player: createAdaptiveMemory() }
}

/* ============================================================
 * 4. AIDES LOCALES
 * ============================================================
 * canEnterTile / isInsideMap / manhattan / findNearestPlayer /
 * monsterById / pickDirection viennent de ../shared — plus de
 * copies locales.
 * ============================================================ */

/**
 * Même ordre que le DIRS de trackerBot.ts (up/down/left/right) —
 * volontairement PAS DIRECTION_OFFSETS de shared.ts (up/right/
 * down/left) : l'ordre change le tie-breaking du BFS et donc le
 * comportement sans historique par rapport à la base.
 */
const DIRS: { dir: Direction; dx: number; dy: number }[] = [
  { dir: 'up', dx: 0, dy: -1 },
  { dir: 'down', dx: 0, dy: 1 },
  { dir: 'left', dx: -1, dy: 0 },
  { dir: 'right', dx: 1, dy: 0 },
]

/**
 * T1 : vitesse effective du tick, selon la distance et le profil du
 * joueur observé (rapide / lent-campé / intermédiaire).
 */
function adaptiveBoostSpeed(obs: PlayerObservation, dist: number): number {
  if (obs.speed >= FAST_PLAYER_SPEED) {
    // Joueur rapide : boost plus tôt et plus fort, sinon il s'échappe.
    return dist <= BOOST_THRESHOLD_FAST ? SPEED_BOOST_FAST : SPEED_NORMAL
  }
  if (obs.camping || obs.speed <= SLOW_PLAYER_SPEED) {
    // Joueur lent / campé : il ne s'enfuit pas, boost rapproché.
    return dist <= BOOST_THRESHOLD_SLOW ? SPEED_BOOST : SPEED_NORMAL
  }
  // Profil intermédiaire : comportement de base.
  return dist <= BOOST_THRESHOLD_BASE ? SPEED_BOOST : SPEED_NORMAL
}

/**
 * Premier pas d'un plus court chemin de `from` vers `target`, en
 * contournant les murs (solides ET destructibles) — adaptation du
 * BFS de trackerBot.ts (qui n'y est pas exporté) ; l'ordre d'exploration
 * est identique pour que les égalités de distance soient résolues
 * de la même façon.
 *
 * @returns la direction du premier pas, ou null si `target` est
 *          injoignable.
 */
function findTrackerPathDirection(
  map: GameMap,
  from: Position,
  target: Position,
): BotDirection | null {
  if (from.x === target.x && from.y === target.y) return 'none'

  const key = (p: Position) => `${p.x},${p.y}`
  const seen = new Set<string>([key(from)])
  const queue: { pos: Position; first: Direction }[] = []

  // Amorce : chaque voisin accessible porte la direction du premier pas.
  for (const { dir, dx, dy } of DIRS) {
    const next = { x: from.x + dx, y: from.y + dy }
    if (!canEnterTile(map, next)) continue
    if (next.x === target.x && next.y === target.y) return dir
    seen.add(key(next))
    queue.push({ pos: next, first: dir })
  }

  while (queue.length > 0) {
    const current = queue.shift()!
    for (const { dx, dy } of DIRS) {
      const next = { x: current.pos.x + dx, y: current.pos.y + dy }
      if (!canEnterTile(map, next)) continue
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
 * 5. DÉCISION
 * ============================================================ */

/**
 * Décide direction + vitesse du traqueur adaptatif pour ce tick.
 *
 * - mort / introuvable ou encagé → 'none' ;
 * - pas de joueur vivant → pas aléatoire (comme la base) ;
 * - T2 : BFS vers la position prédite (si le joueur fuit en ligne
 *   droite et que la visée est sur la carte), sinon position réelle ;
 * - T3 : si BFS ne trouve rien, meilleur pas glouton qui rapproche
 *   (jamais d'attente) ;
 * - T1 : la vitesse est adaptée au profil observé du joueur.
 */
export function decideAdaptiveTrackerAction(
  brain: AdaptiveTrackerBrain,
  state: GameState,
  monsterId: string,
  random: BotRandom = Math.random,
): TrackerAction {
  const monster = monsterById(state, monsterId)
  if (!monster || !monster.alive) {
    return { monsterId, direction: 'none', speed: SPEED_NORMAL }
  }

  // Cases accessibles (aucun mur franchissable, pas de bord de carte)
  const walkable = DIRS.filter(({ dx, dy }) =>
    canEnterTile(state.map, {
      x: monster.position.x + dx,
      y: monster.position.y + dy,
    })
  )

  if (walkable.length === 0) {
    return { monsterId, direction: 'none', speed: SPEED_NORMAL }
  }

  const targetRef = findNearestPlayer(state, monster.position)
  const target = targetRef ? targetRef.position : null

  // Pas de joueur vivant → patrouille aléatoire (comme la base,
  // aléa injecté).
  if (!target) {
    return {
      monsterId,
      direction: pickDirection(walkable.map((w) => w.dir), random),
      speed: SPEED_NORMAL,
    }
  }

  const dist = manhattan(monster.position, target)
  const obs = observePlayer(brain.player, target, monster.position)

  // T1 : vitesse adaptée au profil du joueur
  const speed = adaptiveBoostSpeed(obs, dist)

  // T2 : viser la position prédite si le joueur fuit en ligne droite
  // (lead ∝ vitesse mesurée, horizon 1 tick : le traqueur est
  // rapide), et que la visée n'est pas sortie de la carte.
  const predicted = predictPosition(target, obs.dominantDirection, predictLead(obs))
  const aim = isInsideMap(state.map, predicted) ? predicted : target

  const step = findTrackerPathDirection(state.map, monster.position, aim)
  if (step !== null) {
    return { monsterId, direction: step, speed }
  }

  // T3 : joueur injoignable → ne pas attendre : le meilleur pas
  // glouton qui rapproche du joueur (le BFS retente au tick suivant).
  let best: (typeof DIRS)[number] | null = null
  let bestDist = Infinity
  for (const candidate of walkable) {
    const next = {
      x: monster.position.x + candidate.dx,
      y: monster.position.y + candidate.dy,
    }
    const d = manhattan(next, target)
    if (d < bestDist) {
      best = candidate
      bestDist = d
    }
  }
  if (best && bestDist < dist) {
    return { monsterId, direction: best.dir, speed }
  }

  return { monsterId, direction: 'none', speed }
}

/* ============================================================
 * 6. STRATÉGIE « PLUG-AND-PLAY »
 * ------------------------------------------------------------
 * Le brain est porté par l'entité (voir AdaptiveTrackerMonster) :
 * plus de Map au niveau du module — une partie terminée ne laisse
 * pas de mémoire pour la suivante, et les tests n'ont plus d'état
 * partagé entre eux. Même signature que TrackerBotStrategy.
 * ============================================================ */

/** Traqueur adaptatif : un Tracker qui porte son brain. */
export interface AdaptiveTrackerMonster extends TrackerEntity {
  brain: AdaptiveTrackerBrain
}

/** Fabrique un Tracker adaptatif : entité de base + brain. */
export function createAdaptiveTracker(
  id: string,
  position: Position,
): AdaptiveTrackerMonster {
  return { ...createTracker(id, position), brain: createAdaptiveTrackerBrain() }
}

export const AdaptiveTrackerBotStrategy: BotStrategy = {
  decide(
    state: GameState,
    monsterId: string,
    random: BotRandom = Math.random,
  ): TrackerAction {
    const monster = monsterById(state, monsterId)
    if (!monster || !monster.alive) {
      return { monsterId, direction: 'none', speed: SPEED_NORMAL }
    }

    // Le brain est normalement créé avec l'entité
    // (createAdaptiveTracker) ; ce rattrapage couvre les entités
    // créées en dehors de la fabrique.
    const adaptive = monster as AdaptiveTrackerMonster
    if (!adaptive.brain) {
      adaptive.brain = createAdaptiveTrackerBrain()
    }

    return decideAdaptiveTrackerAction(adaptive.brain, state, monsterId, random)
  },
}

/**
 * Définition du Tracker adaptatif pour le registre partagé
 * (src/bots/registry.ts) : même type et stats que le Tracker de
 * base, la création attache le brain à l'entité et la stratégie est
 * adaptative — sans historique d'observation, le comportement est
 * celui de la base.
 */
export const ADAPTIVE_TRACKER_DEFINITION: BotDefinition = {
  ...TRACKER_DEFINITION,
  create: createAdaptiveTracker,
  strategy: AdaptiveTrackerBotStrategy,
}
