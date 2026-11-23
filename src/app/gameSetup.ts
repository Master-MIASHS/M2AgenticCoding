// TEMP : adaptateur provisoire choix du Lobby → (map, players), en attendant que
// Generation/Maps et Characters/Core disent qui doit le fournir.
// Cf. https://github.com/maximiliense/M2AgenticCoding/pull/95#issuecomment-6913035723
import type { GameMap } from '../../types/Map'
import type { Player } from '../../types/Player'
import { generateMap } from '../generation/generateMap'
import { LEVELS, findLevel } from './levels'

// Chaque niveau connaît sa taille (voir ./levels.ts), mais Level.difficulty
// est un libellé d'affichage pour le Lobby ('Facile', 'Moyen', 'Difficile'),
// pas une valeur du type Difficulty de generateMap.ts. Tant que 'random' est
// la seule difficulté réellement câblée côté Generation/Maps, tous les
// niveaux y passent, quelle que soit leur taille ou leur libellé affiché.
export function createMapForLevel(levelId: string): GameMap {
  const level = findLevel(levelId) ?? LEVELS[0]
  return generateMap({ ...level.size, difficulty: 'random' })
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
