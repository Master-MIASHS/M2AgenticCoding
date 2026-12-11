// TEMP : adaptateur provisoire choix du Lobby → (map, players), en attendant que
// Generation/Maps et Characters/Core disent qui doit le fournir.
// Cf. https://github.com/maximiliense/M2AgenticCoding/pull/95#issuecomment-6913035723
import type { GameMap } from '../../types/Map'
import type { Position } from '../../types/Position'
import type { Player } from '../../types/Player'
import type { BotEntity } from '../../types/BotStrategy'
import { spawnBot } from '../bots/registry'
import { manhattan } from '../bots/shared'
import { reachableCells } from '../generation/grid'
import { generateMap, type Difficulty } from '../generation/generateMap'
import { LEVELS, findLevel } from './levels'

// Level.difficulty est un libellé d'affichage ('Facile', 'Moyen', 'Difficile'), pas une
// valeur du type Difficulty de generateMap.ts : la correspondance est faite ici.
// Facile → automate cellulaire, Moyen → Prim, Difficile → labyrinthe DFS ; un niveau inconnu → 'random'.
const LEVEL_GENERATORS: Record<string, Difficulty> = {
  'training-ground': 'cellular',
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

/**
 * Positions de départ des ennemis : d'abord les spawns laissés libres par les
 * joueurs (s'ils sont à au moins MIN_ENEMY_DISTANCE cases), puis, comme une carte n'en a que 4, des cases de sol accessibles à
 * au moins MIN_ENEMY_DISTANCE cases des joueurs. Chaque nouvelle case est la
 * plus éloignée des positions déjà prises, pour étaler les ennemis.
 * Déterministe : même carte, mêmes positions. Sur une petite carte, il peut y
 * avoir moins de positions que d'ennemis : on en place moins plutôt que trop près.
 */
function enemyStartPositions(map: GameMap, playerPositions: readonly Position[], count: number): Position[] {
  // Les spawns libres ne servent que s'ils sont assez loin : avec l'automate cellulaire,
  // ils ne sont plus forcément dans les coins et peuvent être collés au joueur.
  const farEnough = (p: Position) => playerPositions.every((player) => manhattan(p, player) >= MIN_ENEMY_DISTANCE)
  const chosen = map.spawnPoints
    .slice(playerPositions.length)
    .filter(farEnough)
    .slice(0, count)
    .map((p) => ({ ...p }))
  const taken = (p: Position) => [...playerPositions, ...chosen].some((q) => q.x === p.x && q.y === p.y)

  // `reachableCells` (Generation/Maps, grid.ts) : cases FLOOR/SPAWN atteignables
  // sans traverser de mur, même critère que la validité des cartes générées.
  const candidates = reachableCells(map.tiles, playerPositions).filter(farEnough)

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
