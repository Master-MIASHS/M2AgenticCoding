import type { Position } from './Position';

/**
 * Explosion produite par tick() quand une bombe atteint timer 0.
 * Transitoire : elle ne survit qu'au tick courant (voir core/actions).
 *
 * Le Core renseigne `cells` à la détonation. Le champ reste facultatif
 * pour les appels qui utilisent `isHitByExplosion` avant la détonation
 * ou pour des explosions sans zone enregistrée.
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
  /**
   * Entités ayant déjà reçu les dégâts de cette explosion, maintenu par
   * `resolveGameRules`. Une explosion ne blesse une même entité qu'UNE FOIS,
   * même si les règles se relancent (déplacement, ennemis) pendant que
   * l'explosion est encore dans l'état — sans ce garde-fou, chaque appel
   * réappliquerait les dégâts. Transitoire, comme le reste du type.
   */
  damagedIds?: string[];
}
