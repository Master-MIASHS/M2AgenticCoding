import { isHitByExplosion } from '../../core/rules'
import type { Explosion } from '../../../types/Explosion'
import type { GameMap } from '../../../types/Map'
import type { Position } from '../../../types/Position'

/**
 * Cases touchées par une explosion selon la règle du Core (isHitByExplosion) :
 * celles que la flamme atteint vraiment, en tenant compte des murs. Le rendu
 * consulte la règle pour chaque case de la carte, sans rien supposer de la forme
 * de l'explosion : il affiche exactement ce que le Core considère comme touché.
 */
export function cellsHitByExplosion(explosion: Explosion, map: GameMap): Position[] {
  const cells: Position[] = []

  for (let y = 0; y < map.height; y += 1) {
    for (let x = 0; x < map.width; x += 1) {
      if (isHitByExplosion(map, explosion, { x, y })) {
        cells.push({ x, y })
      }
    }
  }

  return cells
}
