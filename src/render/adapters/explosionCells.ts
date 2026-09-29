import type { Explosion } from '../../../types/Explosion'
import type { GameMap } from '../../../types/Map'
import type { Position } from '../../../types/Position'

const CROSS_STEPS: readonly Position[] = [
  { x: 0, y: -1 },
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
]

/**
 * TODO(Core/Rules, Bombs/Objects) : adaptateur temporaire, à supprimer quand le
 * Core fournira les cases touchées par une explosion.
 *
 * types/Explosion.ts donne le centre et la portée, mais pas les cases réellement
 * touchées : c'est au Core de dire où la flamme s'arrête (murs, blocs cassables).
 * En attendant, on affiche une croix complète de `range` cases autour du centre,
 * bornée aux limites de la carte, SANS aucune logique de murs : c'est une
 * approximation visuelle, pas une règle de jeu.
 *
 * Pour la remplacer :
 * - soit le Core ajoute `cells` à Explosion, et l'ExplosionRenderer l'utilise
 *   directement ;
 * - soit une fonction du Core, comme isHitByExplosion (branche
 *   feature/core-state-player), est passée au renderer par son option `resolveCells`.
 */
export function approximateExplosionCells(
  explosion: Readonly<Pick<Explosion, 'position' | 'range'>>,
  map?: Readonly<Pick<GameMap, 'width' | 'height'>>,
): Position[] {
  const { position, range } = explosion
  const cells: Position[] = [{ x: position.x, y: position.y }]

  for (const step of CROSS_STEPS) {
    for (let distance = 1; distance <= range; distance += 1) {
      const cell = { x: position.x + step.x * distance, y: position.y + step.y * distance }
      if (map && !isOnMap(cell, map)) {
        break
      }
      cells.push(cell)
    }
  }

  return cells
}

function isOnMap(cell: Position, map: Readonly<Pick<GameMap, 'width' | 'height'>>): boolean {
  return cell.x >= 0 && cell.y >= 0 && cell.x < map.width && cell.y < map.height
}
