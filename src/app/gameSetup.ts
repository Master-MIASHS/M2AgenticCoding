// TEMP : adaptateur provisoire choix du Lobby → (map, players), en attendant que
// Generation/Maps et Characters/Core disent qui doit le fournir.
// Cf. https://github.com/maximiliense/M2AgenticCoding/pull/95#issuecomment-6913035723
import type { GameMap } from '../../types/Map'
import type { Player } from '../../types/Player'
import type { BotEntity } from '../../types/BotStrategy'
import { spawnBot } from '../bots/registry'
import { generateMap } from '../generation/generateMap'
import { generateDfsMap } from '../generation/algorithms/dfs'
import { LEVELS, findLevel } from './levels'

// Difficile : labyrinthe DFS à couloirs longs (Akil, #225). Facile et Moyen : labyrinthe DFS
// de murs cassables à graine fixe par niveau (Cédric, #239). Un niveau inconnu retombe sur le premier.
export function createMapForLevel(levelId: string): GameMap {
  const level = findLevel(levelId) ?? LEVELS[0]
  return level.id === 'volcanic-labyrinth'
    ? generateDfsMap(level.size)
    : generateMap({ ...level.size, difficulty: level.difficulty })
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

/** Ennemis d'une partie solo. Choix : Ghost et Tracker, qui jouent par la voie contrat (la plus simple) ; les 4 autres sont jouables par la voie orchestrée depuis #208. */
export const SOLO_ENEMY_TYPES = ['ghost', 'tracker'] as const

/**
 * Place les ennemis sur les points d'apparition laissés libres par les joueurs.
 * Seulement en solo : à deux, la partie reste un duel entre joueurs.
 * Suppose, comme createPlayers, que les joueurs occupent les premiers spawns.
 */
export function createEnemies(map: GameMap, playerCount: number): BotEntity[] {
  if (playerCount !== 1) return []
  const freeSpawns = map.spawnPoints.slice(playerCount)
  return SOLO_ENEMY_TYPES.slice(0, freeSpawns.length).map((type, index) =>
    spawnBot(type, `enemy-${type}-${index + 1}`, { ...freeSpawns[index] }),
  )
}
