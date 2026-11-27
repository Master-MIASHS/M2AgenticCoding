import type { Position } from './Position';

/**
 * Explosion produite par tick() quand une bombe atteint timer 0.
 * Transitoire : elle ne survit qu'au tick courant (voir core/actions).
 *
 * `cells` et `damage` sont optionnels pour l'instant : le Rendering
 * utilise `cells` dès qu'il est présent (sinon il consulte
 * `isHitByExplosion`, la règle du Core, case par case).
 */
export interface Explosion {
  id: string;
  position: Position;
  range: number;
  /** Cases réellement touchées, centre inclus, après prise en compte des murs. */
  cells?: Position[];
  /** Dégâts infligés à chaque personnage présent dans `cells`. */
  damage?: number;
  /**
   * Auteur de la bombe à l'origine de l'explosion, s'il y en a un
   * (`bomb.ownerId`). Sert aux règles d'immunité à sa propre explosion
   * (ex. le Bomber, `is_immune_to_own_explosion`).
   */
  ownerId?: string;
}
