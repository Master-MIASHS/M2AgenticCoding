/**
 * ============================================================
 * trackerBot.ts
 * ------------------------------------------------------------
 * Ennemi "Tracker / Traqueur" — difficulté : Moyen
 *
 * Stats (table de design) :
 *   Difficulté : Moyen
 *   Vitesse    : 1.0 (normale) → 1.5 si distance ≤ seuil
 *   Vie        : 1
 *   Dégâts     : 1
 *   Drop       : 0 (aucun)
 *   Capacité   : can_track_player
 *
 * Comportement :
 *   - Traque en permanence le joueur vivant le plus proche
 *     (find_nearest_player via distance de Manhattan).
 *   - Accélère à 1.5 quand il s'approche du joueur
 *     (update_speed_based_on_distance).
 *   - Ne traverse aucun mur (ni solide, ni destructible).
 *   - Mouvement aléatoire si aucun joueur n'est en vie.
 *
 * Types : Position, GameMap et TileType viennent du contrat
 *   partagé Core/Rules (types/Position.ts, types/Map.ts).
 *   Ne pas les redéfinir localement : les valeurs de TileType
 *   sont en majuscules ('WALL', 'WALL_DESTRUCTIBLE') et toute
 *   copie locale divergente casse silencieusement les collisions.
 * ============================================================
 */

import type {
  BotDefinition,
  BotDirection,
  BotGameState,
  BotRandom,
  BotStrategy,
} from '../../../types/BotStrategy'
import type { GameMap } from '../../../types/Map'
import type { Position } from '../../../types/Position'
import {
  canEnterTile,
  findNearestPlayer,
  manhattan,
  monsterById,
  pickDirection,
  walkableDirections,
} from '../shared'

/* ============================================================
 * 1. TYPES
 *    Tout vient de types/BotStrategy.ts : plus aucun GameState,
 *    Direction ni BotStrategy redéfini localement.
 * ============================================================ */

/** Alias locaux, pour que le corps du fichier reste lisible. */
type Direction = BotDirection
type GameState = BotGameState

/* ============================================================
 * 2. ENTITÉ & STATS
 * ============================================================ */

export const TRACKER_TYPE = 'tracker' as const

export const TRACKER_STATS = {
  speed: 1.0,
  hp: 1,
  damage: 1,
  dropRate: 0,
  canTrackPlayer: true,
} as const

export interface TrackerEntity {
  id: string
  type: typeof TRACKER_TYPE
  difficulty: 'Moyen'
  position: Position
  stats: typeof TRACKER_STATS
  abilities: ['can_track_player']
  alive: boolean
}

export function createTracker(id: string, position: Position): TrackerEntity {
  return {
    id,
    type: TRACKER_TYPE,
    difficulty: 'Moyen',
    position: { ...position },
    stats: { ...TRACKER_STATS },
    abilities: ['can_track_player'],
    alive: true,
  }
}

/* ============================================================
 * 3. ACTION RETOURNÉE
 *    (étend MonsterAction avec le champ speed pour que le Core
 *     puisse appliquer la bonne vitesse au déplacement)
 * ============================================================ */

export interface TrackerAction {
  monsterId: string
  direction: Direction
  /** Vitesse effective ce tick : 1.0 (normal) ou 1.5 (boost). */
  speed: number
}

/* ============================================================
 * 4. CONSTANTES DE COMPORTEMENT
 * ============================================================ */

/** Distance Manhattan en dessous de laquelle le Tracker accélère. */
const SPEED_BOOST_THRESHOLD = 4
const SPEED_NORMAL = 1.0
const SPEED_BOOST  = 1.5

/* ============================================================
 * 5. FONCTIONS CLÉS (nommées selon la spec)
 * ============================================================ */

const DIRS: { dir: Direction; dx: number; dy: number }[] = [
  { dir: 'up',    dx:  0, dy: -1 },
  { dir: 'down',  dx:  0, dy:  1 },
  { dir: 'left',  dx: -1, dy:  0 },
  { dir: 'right', dx:  1, dy:  0 },
]

/**
 * update_speed_based_on_distance
 * Retourne 1.5 si le joueur est à portée courte, 1.0 sinon.
 */
function updateSpeedBasedOnDistance(from: Position, target: Position): number {
  return manhattan(from, target) <= SPEED_BOOST_THRESHOLD ? SPEED_BOOST : SPEED_NORMAL
}

/**
 * Le Tracker ne traverse aucun mur (ni indestructible, ni destructible) :
 * il appelle donc `canEnterTile` partagé sans l'option de traversée,
 * contrairement au Ghost.
 */
function trackerCanEnter(map: GameMap, pos: Position): boolean {
  return canEnterTile(map, pos)
}

/**
 * Premier pas d'un plus court chemin de `from` vers `target`,
 * en contournant les murs (solides ET destructibles).
 *
 * Un gradient de Manhattan ne suffit pas : il fait avancer le
 * Tracker droit sur un WALL_DESTRUCTIBLE, où il reste collé,
 * alors que sa spec dit qu'il contourne. On fait donc un BFS,
 * en explorant les voisins dans l'ordre de DIRS pour que le
 * résultat soit déterministe à distance égale.
 *
 * @returns la direction du premier pas, ou null si le joueur
 *          est injoignable.
 */
function findPathDirection(
  map: GameMap,
  from: Position,
  target: Position,
): Direction | null {
  if (from.x === target.x && from.y === target.y) return 'none'

  const key = (p: Position) => `${p.x},${p.y}`
  const seen = new Set<string>([key(from)])
  const queue: { pos: Position; first: Direction }[] = []

  // Amorce : chaque voisin accessible porte la direction du premier pas.
  for (const { dir, dx, dy } of DIRS) {
    const next = { x: from.x + dx, y: from.y + dy }
    if (!trackerCanEnter(map, next)) continue
    if (next.x === target.x && next.y === target.y) return dir
    seen.add(key(next))
    queue.push({ pos: next, first: dir })
  }

  while (queue.length > 0) {
    const current = queue.shift()!
    for (const { dx, dy } of DIRS) {
      const next = { x: current.pos.x + dx, y: current.pos.y + dy }
      if (!trackerCanEnter(map, next)) continue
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
 * 6. STRATÉGIE PRINCIPALE
 * ============================================================ */

export const TrackerBotStrategy: BotStrategy = {
  decide(state: GameState, monsterId: string, random: BotRandom = Math.random): TrackerAction {
    const monster = monsterById(state, monsterId)

    if (!monster || !monster.alive) {
      return { monsterId, direction: 'none', speed: SPEED_NORMAL }
    }

    // Cases accessibles sans mur ni bord de carte
    const walkable = walkableDirections(state, monster.position)

    if (walkable.length === 0) {
      return { monsterId, direction: 'none', speed: SPEED_NORMAL }
    }

    const target = findNearestPlayer(state, monster.position)

    // Pas de joueur vivant → patrouille, aléa injecté (voir BotRandom)
    if (!target) {
      return { monsterId, direction: pickDirection(walkable, random), speed: SPEED_NORMAL }
    }

    // Vitesse adaptée à la proximité du joueur
    const speed = updateSpeedBasedOnDistance(monster.position, target.position)

    // Premier pas d'un plus court chemin, murs contournés.
    const step = findPathDirection(state.map, monster.position, target.position)

    // Joueur injoignable (couloir entièrement bloqué) : le Tracker
    // attend plutôt que de s'enfermer dans un cul-de-sac.
    if (step === null) {
      return { monsterId, direction: 'none', speed }
    }

    return { monsterId, direction: step, speed }
  },
}

/* ============================================================
 * 7. ENREGISTREMENT (même pattern que GhostBot)
 * ============================================================ */

export const TRACKER_DEFINITION: BotDefinition = {
  type: TRACKER_TYPE,
  create: createTracker,
  strategy: TrackerBotStrategy,
}
