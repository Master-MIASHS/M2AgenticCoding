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
 * gérées par le Core / le contrôleur. Le brain est géré par
 * `AdaptiveGhostBotStrategy` (un par monstre, supprimé à la mort) ;
 * `decideAdaptiveGhostAction` accepte aussi un brain fourni par
 * l'appelant (pratique pour les tests).
 *
 * Les stats et la création du monstre relèvent de l'équipe
 * Characters — ce fichier n'en définit aucune.
 *
 * Aucune dépendance Phaser / Svelte.
 */

import type { BotStrategy } from '../../../types/BotStrategy'
import type {
  Direction,
  GameState,
  Monster,
  MonsterAction,
} from './GhostBot'
import { canMonsterEnterTile } from './GhostBot'
import type { GameMap } from '../../../types/Map'
import type { Position } from '../../../types/Position'
import {
  createAdaptiveMemory,
  manhattan,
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

/* ============================================================
 * 2. AIDES LOCALES
 * ============================================================ */

/** Même ordre que GhostBot.ts (déterminisme des égalités du glouton). */
const DIRS: { dir: Direction; dx: number; dy: number }[] = [
  { dir: 'up', dx: 0, dy: -1 },
  { dir: 'down', dx: 0, dy: 1 },
  { dir: 'left', dx: -1, dy: 0 },
  { dir: 'right', dx: 1, dy: 0 },
]

function isInsideMap(map: GameMap, pos: Position): boolean {
  return pos.x >= 0 && pos.x < map.width && pos.y >= 0 && pos.y < map.height
}

/** Position du joueur vivant le plus proche, ou null (comme la base). */
function findNearestAlivePlayer(
  state: GameState,
  from: Position,
): Position | null {
  const alive = state.players.filter((p) => p.alive)
  if (alive.length === 0) return null
  return alive.reduce((closest, p) =>
    manhattan(from, p.position) < manhattan(from, closest.position) ? p : closest
  ).position
}

function getMonster(state: GameState, monsterId: string): Monster | undefined {
  return state.monsters.find((m) => m.id === monsterId)
}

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
  for (const { dir, dx, dy } of DIRS) {
    const next = { x: from.x + dx, y: from.y + dy }
    if (!canMonsterEnterTile(map, next, monster)) continue
    if (next.x === target.x && next.y === target.y) return dir
    seen.add(key(next))
    queue.push({ pos: next, first: dir })
  }

  while (queue.length > 0) {
    const current = queue.shift()!
    for (const { dx, dy } of DIRS) {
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
): MonsterAction {
  const monster = getMonster(state, monsterId)
  if (!monster || !monster.alive) {
    return { monsterId, direction: 'none' }
  }

  const walkable = DIRS.filter(({ dx, dy }) =>
    canMonsterEnterTile(
      state.map,
      { x: monster.position.x + dx, y: monster.position.y + dy },
      monster,
    )
  )

  if (walkable.length === 0) {
    return { monsterId, direction: 'none' }
  }

  const target = findNearestAlivePlayer(state, monster.position)

  // G3 : pas de joueur vivant → patrouille aléatoire (comme la base).
  if (!target) {
    brain.blockedTicks = 0
    const random = walkable[Math.floor(Math.random() * walkable.length)]
    return { monsterId, direction: random.dir }
  }

  // G1 : viser la position prédite si le joueur fuit en ligne droite
  // (lead ∝ vitesse mesurée, horizon 2 ticks : le fantôme est lent).
  const obs = observePlayer(brain.player, target, monster.position)
  const aim = predictPosition(target, obs.dominantDirection, predictLead(obs, 2))

  // Glouton : la case franchissable qui rapproche le plus de la visée
  // (premier candidat gagne les égalités, comme la base).
  let best: (typeof DIRS)[number] | null = null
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
 * Gère elle-même un brain par monstre (créé à la première décision,
 * supprimé quand le monstre meurt ou disparaît de l'état). À
 * enregistrer dans le registre de monstres à la place de
 * GhostBotStrategy — même signature, aucune autre modification.
 * ============================================================ */

const adaptiveGhostBrains = new Map<string, AdaptiveGhostBrain>()

export const AdaptiveGhostBotStrategy: BotStrategy = {
  decide(state: GameState, monsterId: string): MonsterAction {
    const monster = getMonster(state, monsterId)
    if (!monster || !monster.alive) {
      adaptiveGhostBrains.delete(monsterId)
      return { monsterId, direction: 'none' }
    }

    let brain = adaptiveGhostBrains.get(monsterId)
    if (!brain) {
      brain = createAdaptiveGhostBrain()
      adaptiveGhostBrains.set(monsterId, brain)
    }

    return decideAdaptiveGhostAction(brain, state, monsterId)
  },
}
