// TEMP : adaptateur provisoire choix du Lobby → (map, players), en attendant que
// Generation/Maps et Characters/Core disent qui doit le fournir.
// Cf. https://github.com/maximiliense/M2AgenticCoding/pull/95#issuecomment-6913035723
import type { GameMap } from '../../types/Map'
import type { Player } from '../../types/Player'
import { generateMap } from '../generation/generateMap'

// Tailles impaires classiques de Bomberman. Le niveau ne joue que sur la
// taille ; difficulty est fixe a 'random', seule valeur branchee pour
// l'instant cote Generation/Maps (voir src/generation/generateMap.ts).
const LEVEL_SIZES: Record<string, { width: number; height: number }> = {
  'training-ground': { width: 11, height: 9 },
  'abandoned-factory': { width: 13, height: 11 },
  'volcanic-labyrinth': { width: 15, height: 13 },
}

const DEFAULT_SIZE = LEVEL_SIZES['training-ground']

export function createMapForLevel(levelId: string): GameMap {
  return generateMap({ ...(LEVEL_SIZES[levelId] ?? DEFAULT_SIZE), difficulty: 'random' })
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
