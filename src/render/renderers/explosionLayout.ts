import type { Position } from '../../../types/Position'

export type ExplosionSegmentKind = 'center' | 'arm' | 'end'

export interface ExplosionSegment {
  readonly position: Position
  readonly kind: ExplosionSegmentKind
  /**
   * Rotation du sprite, en degrés dans le sens horaire : branches et extrémités
   * sont dessinées vers la droite (0°), puis pivotées vers le bas (90°), la gauche
   * (180°) ou le haut (270°).
   */
  readonly angle: number
  /** Distance au centre, en cases : sert à échelonner la propagation. */
  readonly distance: number
}

/**
 * Choisit, pour chaque case touchée, le segment de flamme à afficher et son
 * orientation : centre, branche, ou extrémité si la case suivante dans la même
 * direction n'est pas touchée.
 *
 * Purement visuel : les cases touchées viennent du Core, ou de l'adaptateur
 * temporaire ; cette fonction ne décide pas lesquelles le sont.
 */
export function layoutExplosion(center: Position, cells: readonly Position[]): ExplosionSegment[] {
  const touchedCells = new Map(cells.map((cell) => [positionKey(cell), cell]))

  return [...touchedCells.values()].map((cell): ExplosionSegment => {
    const dx = cell.x - center.x
    const dy = cell.y - center.y
    const distance = Math.abs(dx) + Math.abs(dy)

    // Le centre, ou une case hors de la croix : flamme centrale, sans orientation.
    if ((dx === 0) === (dy === 0)) {
      return { position: cell, kind: 'center', angle: 0, distance }
    }

    const step = { x: Math.sign(dx), y: Math.sign(dy) }
    const next = { x: cell.x + step.x, y: cell.y + step.y }
    return {
      position: cell,
      kind: touchedCells.has(positionKey(next)) ? 'arm' : 'end',
      angle: armAngle(step),
      distance,
    }
  })
}

function armAngle(step: Position): number {
  if (step.x > 0) return 0
  if (step.y > 0) return 90
  if (step.x < 0) return 180
  return 270
}

function positionKey(position: Position): string {
  return `${position.x},${position.y}`
}
