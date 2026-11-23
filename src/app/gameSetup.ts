// TEMP : adaptateur provisoire choix du Lobby → (map, players), en attendant que
// Generation/Maps et Characters/Core disent qui doit le fournir.
// Cf. https://github.com/maximiliense/M2AgenticCoding/pull/95#issuecomment-6913035723
import type { GameMap } from '../../types/Map'
import type { Player } from '../../types/Player'
import { generateMap } from '../generation/generateMap'
import { LEVELS, findLevel } from './levels'

// generateMap n'a pas encore de paramètre de difficulté : le niveau ne joue que
// sur la taille. Un niveau inconnu retombe sur le premier.
export function createMapForLevel(levelId: string): GameMap {
  return generateMap((findLevel(levelId) ?? LEVELS[0]).size)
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
