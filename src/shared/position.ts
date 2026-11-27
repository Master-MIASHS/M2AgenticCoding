import type { Position } from '../../types/Position';

/**
 * Vrai si deux positions désignent la même case de la grille.
 *
 * Utilitaire partagé (cf. `.agents/skills/conventions-projet-boom`) : à
 * importer d'ici plutôt que de redéfinir une copie privée dans chaque module
 * (Core, Bombs/Objects, ...).
 */
export function samePosition(a: Position, b: Position): boolean {
  return a.x === b.x && a.y === b.y;
}
