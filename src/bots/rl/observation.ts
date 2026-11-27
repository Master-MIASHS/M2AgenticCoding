/**
 * ============================================================
 * Discrétisation de l'état — partagée par tous les ennemis RL
 * ------------------------------------------------------------
 * Le Q-learning tabulaire a besoin d'un nombre FINI d'états. Le
 * GameState réel est continu en pratique (toute carte, toute
 * position) : on le réduit donc à une empreinte locale, centrée
 * sur l'agent, qui tient en quelques milliers de combinaisons.
 *
 * Ce que l'agent « voit », et rien de plus :
 *   - la direction grossière de sa cible (signe de dx et dy) ;
 *   - sa distance à la cible, en 3 paliers ;
 *   - quelles cases voisines sont franchissables ;
 *   - s'il est lui-même dans le souffle d'une bombe active ;
 *   - lesquelles de ses 4 voisines sont dans un souffle.
 *
 * Soit 9 × 3 × 16 × 2 × 16 = 13 824 états au maximum, et bien
 * moins en pratique puisque la table ne stocke que le visité.
 *
 * Les règles de franchissement et de souffle NE SONT PAS
 * réimplémentées ici : on appelle `canMoveTo` et
 * `isHitByExplosion` du Core, pour que l'agent apprenne sur les
 * mêmes règles que celles appliquées en partie.
 * ============================================================
 */

import type { Direction } from '../../../types/Direction'
import type { BotGameState } from '../../../types/BotStrategy'
import type { BotPlayerRef } from '../../../types/BotStrategy'
import type { Position } from '../../../types/Position'
import { isHitByExplosion } from '../../core/rules'
import { canEnterTile } from '../shared'
import type { RLStateKey } from './types'

/** Les 4 directions, dans l'ordre canonique de `RL_ACTIONS`. */
const DIRECTIONS: readonly Direction[] = ['up', 'right', 'down', 'left']

const OFFSETS: Record<Direction, Position> = {
  up: { x: 0, y: -1 },
  right: { x: 1, y: 0 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
}

function manhattan(a: Position, b: Position): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y)
}

export function neighbour(from: Position, direction: Direction): Position {
  const offset = OFFSETS[direction]
  return { x: from.x + offset.x, y: from.y + offset.y }
}

/**
 * Cible de l'agent : le joueur vivant le plus proche qui n'est pas
 * lui-même. En cas d'égalité de distance, le premier dans l'ordre
 * de `state.players` — déterministe, donc reproductible.
 */
export function findTarget(state: BotGameState, selfId: string): BotPlayerRef | null {
  let best: BotPlayerRef | null = null
  let bestDistance = Number.POSITIVE_INFINITY

  // L'agent est un ennemi (`state.enemies`), sa cible un joueur.
  const self = state.monsters.find((e) => e.id === selfId)
  if (!self) return null

  for (const candidate of state.players) {
    if (!candidate.alive) continue
    const distance = manhattan(self.position, candidate.position)
    if (distance < bestDistance) {
      best = candidate
      bestDistance = distance
    }
  }

  return best
}

/**
 * Vrai si `cell` serait touchée par une des bombes actuellement
 * posées, murs pris en compte. On traite chaque bombe comme
 * l'explosion qu'elle produira : c'est ce qui permet à l'agent
 * d'anticiper plutôt que de mourir en découvrant le souffle.
 */
export function isInBlastRange(state: BotGameState, cell: Position): boolean {
  return (state.bombs ?? []).some((bomb) =>
    isHitByExplosion(state.map, { id: bomb.id, position: bomb.position, range: bomb.range }, cell),
  )
}

/** Palier de distance : 0 = au contact, 1 = proche (≤ 3), 2 = loin. */
function distanceBucket(distance: number): number {
  if (distance <= 1) return 0
  if (distance <= 3) return 1
  return 2
}

/** Compacte 4 booléens (ordre des directions) en un entier de 0 à 15. */
function bits(flags: readonly boolean[]): number {
  return flags.reduce((acc, flag, index) => (flag ? acc | (1 << index) : acc), 0)
}

/**
 * Empreinte discrète de la situation, du point de vue de `selfId`.
 *
 * Renvoie `null` si l'agent n'est pas dans l'état ou n'est plus en
 * vie : il n'y a alors aucune décision à prendre.
 */
export function encodeObservation(state: BotGameState, selfId: string): RLStateKey | null {
  const self = state.monsters.find((e) => e.id === selfId)
  if (!self || !self.alive) return null

  const target = findTarget(state, selfId)

  // Pas de cible vivante : l'agent n'a plus qu'à survivre. On garde une
  // clé distincte pour que ces situations ne polluent pas les autres.
  const dirX = target ? Math.sign(target.position.x - self.position.x) : 0
  const dirY = target ? Math.sign(target.position.y - self.position.y) : 0
  const bucket = target ? distanceBucket(manhattan(self.position, target.position)) : 2

  const walkable = bits(
    DIRECTIONS.map((direction) => canEnterTile(state.map, neighbour(self.position, direction))),
  )
  const dangerAround = bits(
    DIRECTIONS.map((direction) => isInBlastRange(state, neighbour(self.position, direction))),
  )
  const dangerHere = isInBlastRange(state, self.position) ? 1 : 0
  const hasTarget = target ? 1 : 0

  // MÉMOIRE. `self.direction` est le cap courant, que `movePlayer` met à jour
  // à chaque déplacement accepté par le Core : c'est la seule trace du passé
  // disponible dans l'état, et elle suffit.
  //
  // Sans elle, l'observation était strictement sans mémoire, et deux cases
  // voisines pouvaient se renvoyer la balle indéfiniment — le Ghost
  // oscillait « right left right left » sans jamais approcher sa cible,
  // parce que rien ne distinguait « j'arrive d'ici » de « j'arrive de là ».
  // Avec le cap dans la clé, l'agent peut apprendre à ne pas faire demi-tour.
  const cap = self.direction ? DIRECTIONS.indexOf(self.direction) : -1

  return `${hasTarget}|${dirX},${dirY}|${bucket}|${walkable}|${dangerHere}|${dangerAround}|${cap}`
}

export { DIRECTIONS, manhattan }
