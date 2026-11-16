/**
 * ============================================================
 * Scénarios d'entraînement
 * ------------------------------------------------------------
 * Cartes et placements utilisés pour entraîner les ennemis RL.
 * Partagés entre la génération des politiques et les tests, pour
 * que les deux ne puissent pas décrire des entraînements
 * différents.
 *
 * Tout est DÉTERMINISTE et dérivé de l'index d'épisode : aucun
 * aléatoire, donc un entraînement reproductible au bit près (voir
 * l'en-tête de train.ts sur le contrat de PRNG du projet).
 *
 * Les cartes sont volontairement petites : le Q-learning tabulaire
 * apprend d'autant mieux que l'espace d'états reste modeste, et des
 * épisodes courts gardent la suite de tests rapide en CI.
 * ============================================================
 */

import type { GameMap, Tile } from '../../../types/Map'
import { TileType } from '../../../types/Map'
import type { Player } from '../../../types/Player'
import type { Position } from '../../../types/Position'
import { createInitialState } from '../../core/state'
import type { Episode } from './train'

/** Identifiant de l'agent entraîné. */
export const AGENT_ID = 'rl-agent'
/** Identifiant de sa cible. */
export const TARGET_ID = 'target'

/**
 * Carte rectangulaire : murs sur le pourtour, sol à l'intérieur,
 * plus des murs destructibles aux positions demandées.
 */
export function buildTrainingMap(
  width: number,
  height: number,
  destructibles: readonly Position[] = [],
): GameMap {
  const tiles: Tile[][] = Array.from({ length: height }, (_, y) =>
    Array.from({ length: width }, (_, x) =>
      x === 0 || x === width - 1 || y === 0 || y === height - 1
        ? TileType.WALL
        : TileType.FLOOR,
    ),
  )

  for (const { x, y } of destructibles) {
    if (tiles[y]?.[x] !== undefined) tiles[y][x] = TileType.WALL_DESTRUCTIBLE
  }

  const spawnPoints: Position[] = []
  return { width, height, tiles, spawnPoints }
}

function player(id: string, position: Position): Player {
  return { id, position, direction: 'right', speed: 1, alive: true }
}

/**
 * Épisodes du Bomber. On fait varier la position de la cible autour
 * de l'agent pour que la politique voie les 4 orientations et
 * plusieurs distances, et on ajoute un mur destructible un épisode
 * sur trois afin que l'agent rencontre aussi des couloirs bloqués.
 *
 * Carte 7×5 : l'intérieur fait 5×3, assez grand pour fuir une bombe
 * (fusée de 3 ticks, portée 3) sans être trivial.
 */
export function bomberEpisode(index: number): Episode {
  const targets: readonly Position[] = [
    { x: 3, y: 2 },
    { x: 5, y: 2 },
    { x: 1, y: 2 },
    { x: 3, y: 1 },
    { x: 3, y: 3 },
    { x: 5, y: 3 },
    { x: 1, y: 1 },
    { x: 4, y: 2 },
  ]
  const agents: readonly Position[] = [
    { x: 1, y: 2 },
    { x: 1, y: 1 },
    { x: 5, y: 2 },
    { x: 3, y: 3 },
    { x: 3, y: 1 },
    { x: 1, y: 3 },
    { x: 5, y: 1 },
    { x: 2, y: 2 },
  ]

  const agentAt = agents[index % agents.length]
  const targetAt = targets[(index * 3 + 1) % targets.length]

  // Même case tirée pour les deux : on décale la cible, sinon le Core
  // refuserait le placement et l'épisode n'apprendrait rien.
  const target =
    agentAt.x === targetAt.x && agentAt.y === targetAt.y ? { x: 4, y: 2 } : targetAt

  const destructibles = index % 3 === 0 ? [{ x: 2, y: 3 }] : []
  const map = buildTrainingMap(7, 5, destructibles)

  return {
    state: createInitialState(map, [player(AGENT_ID, agentAt), player(TARGET_ID, target)]),
    selfId: AGENT_ID,
  }
}
