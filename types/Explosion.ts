import type { Position } from './Position';

/**
 * Explosion déclenchée par une bombe.
 * - `position` : centre de l'explosion (case de la bombe)
 * - `range` : portée théorique (nombre de cases dans chaque direction)
 * - `cells` : cases **réellement atteintes** (calculées par `computeBlastZone`),
 *   utilisées par Phaser pour dessiner les flammes sans traverser les murs.
 * - `sourceBombId` : ID de la bombe à l'origine (utile pour chaînes d'explosion).
 */
export interface Explosion {
  id: string;
  position: Position;
  range: number;
  cells: Position[];
  sourceBombId?: string;
}