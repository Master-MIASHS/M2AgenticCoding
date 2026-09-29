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
 * ⚠️ TODO : quand types/ sera figé par Core/Rules,
 *   remplacer les types locaux (section 1) par des imports :
 *     import { Position }            from '../../types/Position'
 *     import { GameMap, TileType }   from '../../types/Map'
 *     import { BotStrategy, ... }    from '../../types/BotStrategy'
 * ============================================================
 */

/* ============================================================
 * 1. TYPES LOCAUX (hypothèse Game Core — à remplacer par des imports)
 * ============================================================ */

type Position = { x: number; y: number }

type Direction = 'up' | 'down' | 'left' | 'right' | 'none'

/** Tuile simplifiée : seules les valeurs utiles à la collision. */
const enum TileType {
  FLOOR       = 'floor',
  WALL        = 'wall',
  DESTRUCTIBLE = 'destructible',
  SPAWN       = 'spawn',
}

type GameMap = {
  width: number
  height: number
  tiles: string[][]   // string[][] pour compatibilité avec TileType en const enum
}

type PlayerRef = { id: string; position: Position; alive: boolean }

type GameState = {
  map: GameMap
  players: PlayerRef[]
  monsters: TrackerEntity[]
  tick: number
}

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

function manhattan(a: Position, b: Position): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y)
}

/**
 * find_nearest_player
 * Renvoie la position du joueur vivant le plus proche,
 * ou null si aucun joueur n'est en vie.
 */
function findNearestPlayer(state: GameState, from: Position): Position | null {
  const alive = state.players.filter(p => p.alive)
  if (alive.length === 0) return null
  return alive.reduce((closest, p) =>
    manhattan(from, p.position) < manhattan(from, closest.position) ? p : closest
  ).position
}

/**
 * update_speed_based_on_distance
 * Retourne 1.5 si le joueur est à portée courte, 1.0 sinon.
 */
function updateSpeedBasedOnDistance(from: Position, target: Position): number {
  return manhattan(from, target) <= SPEED_BOOST_THRESHOLD ? SPEED_BOOST : SPEED_NORMAL
}

function isInsideMap(map: GameMap, pos: Position): boolean {
  return pos.x >= 0 && pos.x < map.width && pos.y >= 0 && pos.y < map.height
}

/**
 * Le Tracker ne traverse aucun mur (ni indestructible, ni destructible).
 */
function canEnterTile(map: GameMap, pos: Position): boolean {
  if (!isInsideMap(map, pos)) return false
  const tile = map.tiles[pos.y][pos.x]
  return tile !== TileType.WALL && tile !== TileType.DESTRUCTIBLE
}

/* ============================================================
 * 6. STRATÉGIE PRINCIPALE
 * ============================================================ */

export interface BotStrategy {
  decide(state: GameState, monsterId: string): TrackerAction
}

export const TrackerBotStrategy: BotStrategy = {
  decide(state: GameState, monsterId: string): TrackerAction {
    const monster = state.monsters.find(m => m.id === monsterId)

    if (!monster || !monster.alive) {
      return { monsterId, direction: 'none', speed: SPEED_NORMAL }
    }

    // Cases accessibles sans mur ni bord de carte
    const walkable = DIRS.filter(({ dx, dy }) =>
      canEnterTile(state.map, {
        x: monster.position.x + dx,
        y: monster.position.y + dy,
      })
    )

    if (walkable.length === 0) {
      return { monsterId, direction: 'none', speed: SPEED_NORMAL }
    }

    const target = findNearestPlayer(state, monster.position)

    // Pas de joueur vivant → patrouille aléatoire
    if (!target) {
      const random = walkable[Math.floor(Math.random() * walkable.length)]
      return { monsterId, direction: random.dir, speed: SPEED_NORMAL }
    }

    // Vitesse adaptée à la proximité du joueur
    const speed = updateSpeedBasedOnDistance(monster.position, target)

    // Direction qui minimise la distance de Manhattan au joueur
    const best = walkable.reduce((bestSoFar, candidate) => {
      const candidatePos = { x: monster.position.x + candidate.dx, y: monster.position.y + candidate.dy }
      const bestPos      = { x: monster.position.x + bestSoFar.dx, y: monster.position.y + bestSoFar.dy }
      return manhattan(candidatePos, target) < manhattan(bestPos, target) ? candidate : bestSoFar
    })

    return { monsterId, direction: best.dir, speed }
  },
}

/* ============================================================
 * 7. ENREGISTREMENT (même pattern que GhostBot)
 * ============================================================ */

export interface MonsterDefinition {
  type: string
  create: (id: string, position: Position) => TrackerEntity
  strategy: BotStrategy
}

export const TRACKER_DEFINITION: MonsterDefinition = {
  type: TRACKER_TYPE,
  create: createTracker,
  strategy: TrackerBotStrategy,
}
