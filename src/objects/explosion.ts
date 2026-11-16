// Bombs/Objects — résolution des dégâts d'explosion.
//
// Fonctions pures, prêtes à être appelées par `resolveExplosion()` côté
// Core/Rules (issue #96) : le Core reste seul à modifier le `GameState`,
// `objects/` ne fait que calculer qui est touché et comment (cf. #76/#29).
// Découplé de `characters/characterModel.ts` par design : `applyDamage` est
// injecté par l'appelant, pour ne pas lier cette PR à celle du modèle de vie.

import type { Explosion } from '../../types/Explosion';
import type { Position } from '../../types/Position';

/** Ce qu'une cible (joueur, ennemi...) doit exposer pour être touchée par une explosion. */
export interface ExplosionTarget {
  id: string;
  position: Position;
  /** Insensible à SA PROPRE explosion (ex. le Bomber) ; reste vulnérable à celles des autres. */
  immuneToOwnExplosion?: boolean;
}

/** Règle de portée du Core (`isHitByExplosion`), injectée pour ne pas dépendre de `GameMap`. */
export type ExplosionHitTest = (explosion: Explosion, position: Position) => boolean;

/**
 * Calcule les IDs des cibles touchées par une explosion : dans la zone
 * d'effet (`isHit`) et pas immunisées contre leur propre bombe.
 * `ownerId` est l'auteur de la bombe à l'origine de l'explosion, si connu.
 */
export function getHitIds<T extends ExplosionTarget>(
  explosion: Explosion,
  targets: readonly T[],
  isHit: ExplosionHitTest,
  ownerId?: string,
): string[] {
  return targets
    .filter((target) => isHit(explosion, target.position))
    .filter((target) => !(target.immuneToOwnExplosion && target.id === ownerId))
    .map((target) => target.id);
}

export interface ExplosionDamageResult<T> {
  targets: T[];
  hitIds: string[];
}

/**
 * Calcule les cibles touchées par une explosion et leur applique `damage`
 * via `applyDamage` (ex. `characterModel.applyDamage`). Les cibles non
 * touchées, ou immunisées contre leur propre bombe, sont renvoyées inchangées.
 */
export function applyExplosionDamage<T extends ExplosionTarget>(
  explosion: Explosion,
  targets: readonly T[],
  isHit: ExplosionHitTest,
  damage: number,
  applyDamage: (target: T, amount: number) => T,
  ownerId?: string,
): ExplosionDamageResult<T> {
  const hitIds = getHitIds(explosion, targets, isHit, ownerId);
  const hitSet = new Set(hitIds);
  return {
    targets: targets.map((target) => (hitSet.has(target.id) ? applyDamage(target, damage) : target)),
    hitIds,
  };
}
