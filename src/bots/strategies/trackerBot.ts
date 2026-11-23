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
  firstStepTowards,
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


/**
 * update_speed_based_on_distance
 * Retourne 1.5 si le joueur est à portée courte, 1.0 sinon.
 */
function updateSpeedBasedOnDistance(from: Position, target: Position): number {
  return manhattan(from, target) <= SPEED_BOOST_THRESHOLD ? SPEED_BOOST : SPEED_NORMAL
}


/**
 * Premier pas d'un plus court chemin, délégué à `firstStepTowards` de
 * ../shared : le même BFS servait aux dépendances du Bomber et du
 * Sprinter, il a donc été remonté là plutôt que dupliqué.
 *
 * Le Tracker ne traverse aucun mur : il n'active pas l'option de
 * traversée, contrairement au Ghost.
 */
function findPathDirection(
  map: GameMap,
  from: Position,
  target: Position,
): Direction | null {
  const pas = firstStepTowards(map, from, target)
  return pas as Direction | null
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
