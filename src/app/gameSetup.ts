// TEMP : adaptateur provisoire choix du Lobby → (map, players), en attendant que
// Generation/Maps et Characters/Core disent qui doit le fournir.
// Cf. https://github.com/maximiliense/M2AgenticCoding/pull/95#issuecomment-6913035723
import { TileType, type GameMap } from '../../types/Map'
import type { Position } from '../../types/Position'
import type { Player } from '../../types/Player'
import type { BotEntity } from '../../types/BotStrategy'
import { spawnBot } from '../bots/registry'
import { generateMap, type Difficulty } from '../generation/generateMap'
import { LEVELS, findLevel } from './levels'

// Level.difficulty est un libellé d'affichage ('Facile', 'Moyen', 'Difficile'), pas une
// valeur du type Difficulty de generateMap.ts : la correspondance est faite ici.
// Moyen → Prim, Difficile → labyrinthe DFS ; Facile → 'random' en attendant l'automate cellulaire.
const LEVEL_GENERATORS: Record<string, Difficulty> = {
  'abandoned-factory': 'prim',
  'volcanic-labyrinth': 'dfs',
}

export function createMapForLevel(levelId: string): GameMap {
  const level = findLevel(levelId) ?? LEVELS[0]
  return generateMap({ ...level.size, difficulty: LEVEL_GENERATORS[level.id] ?? 'random' })
}

export function createPlayers(map: GameMap, playerCount: number): Player[] {
  return map.spawnPoints.slice(0, playerCount).map((position, index) => ({
    id: `p${index + 1}`,
    position: { ...position },
    direction: 'down',
    speed: 1,
    alive: true,
  }))
}

/**
 * Ennemis d'une partie solo : les six types. Ghost et Tracker jouent par la
 * voie contrat, les quatre autres par la voie orchestrée du pilote (#208).
 */
export const SOLO_ENEMY_TYPES = ['ghost', 'tracker', 'slime', 'bomber', 'sprinter', 'gardien'] as const

/** Distance minimale (Manhattan, en cases) entre un ennemi et un joueur au départ. */
export const MIN_ENEMY_DISTANCE = 4

const NEIGHBOUR_OFFSETS: readonly Position[] = [
  { x: 1, y: 0 },
  { x: -1, y: 0 },
  { x: 0, y: 1 },
  { x: 0, y: -1 },
]

function manhattan(a: Position, b: Position): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y)
}

function isOpen(map: GameMap, p: Position): boolean {
  if (p.y < 0 || p.y >= map.height || p.x < 0 || p.x >= map.width) return false
  const tile = map.tiles[p.y][p.x]
  return tile === TileType.FLOOR || tile === TileType.SPAWN
}

/** Cases libres (sol ou spawn) reliées aux joueurs sans traverser de mur, dans l'ordre de parcours. */
function reachableCells(map: GameMap, from: readonly Position[]): Position[] {
  const seen = new Set<string>()
  const queue: Position[] = []
  for (const start of from) {
    const key = `${start.x},${start.y}`
    if (isOpen(map, start) && !seen.has(key)) {
      seen.add(key)
      queue.push(start)
    }
  }
  for (let i = 0; i < queue.length; i++) {
    for (const offset of NEIGHBOUR_OFFSETS) {
      const next = { x: queue[i].x + offset.x, y: queue[i].y + offset.y }
      const key = `${next.x},${next.y}`
      if (!seen.has(key) && isOpen(map, next)) {
        seen.add(key)
        queue.push(next)
      }
    }
  }
  return queue
}

/**
 * Positions de départ des ennemis : d'abord les spawns laissés libres par les
 * joueurs, puis, comme une carte n'en a que 4, des cases de sol accessibles à
 * au moins MIN_ENEMY_DISTANCE cases des joueurs. Chaque nouvelle case est la
 * plus éloignée des positions déjà prises, pour étaler les ennemis.
 * Déterministe : même carte, mêmes positions.
 */
function enemyStartPositions(map: GameMap, playerPositions: readonly Position[], count: number): Position[] {
  const chosen = map.spawnPoints.slice(playerPositions.length, playerPositions.length + count).map((p) => ({ ...p }))
  const taken = (p: Position) => [...playerPositions, ...chosen].some((q) => q.x === p.x && q.y === p.y)

  const candidates = reachableCells(map, playerPositions).filter(
    (cell) => playerPositions.every((player) => manhattan(cell, player) >= MIN_ENEMY_DISTANCE),
  )

  while (chosen.length < count) {
    let best: Position | null = null
    let bestDistance = -1
    for (const cell of candidates) {
      if (taken(cell)) continue
      const distance = Math.min(...[...playerPositions, ...chosen].map((q) => manhattan(cell, q)))
      if (distance > bestDistance) {
        best = cell
        bestDistance = distance
      }
    }
    if (!best) break
    chosen.push({ ...best })
  }
  return chosen
}

/**
 * Place un ennemi de chaque type, loin du joueur.
 * Seulement en solo : à deux, la partie reste un duel entre joueurs.
 * Suppose, comme createPlayers, que les joueurs occupent les premiers spawns.
 */
export function createEnemies(map: GameMap, playerCount: number): BotEntity[] {
  if (playerCount !== 1) return []
  const playerPositions = map.spawnPoints.slice(0, playerCount)
  const positions = enemyStartPositions(map, playerPositions, SOLO_ENEMY_TYPES.length)
  return positions.map((position, index) => {
    const type = SOLO_ENEMY_TYPES[index]
    return spawnBot(type, `enemy-${type}-${index + 1}`, position)
  })
}
