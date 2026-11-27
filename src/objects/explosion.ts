// Bombs/Objects — zone d'explosion, réaction en chaîne et résolution des dégâts.
//
// Fonctions pures, prêtes à être appelées par `resolveExplosion()` côté
// Core/Rules (issue #96) : le Core reste seul à modifier le `GameState`,
// `objects/` ne fait que calculer qui est touché et comment (cf. #76/#29).
// Découplé de `characters/characterModel.ts` par design : `applyDamage` est
// injecté par l'appelant, pour ne pas lier cette PR à celle du modèle de vie.

import type { Bomb } from '../../types/Bomb';
import type { Explosion } from '../../types/Explosion';
import type { GameMap } from '../../types/Map';
import { TileType } from '../../types/Map';
import type { Position } from '../../types/Position';
import { samePosition } from '../shared/position';
import { BOMB_DEFAULT_DAMAGE } from './config';

/** Résultat du calcul de la zone d'explosion d'une bombe. */
export interface BlastZone {
  /**
   * Cases touchées, centre inclus. Même règle que `isHitByExplosion` (Core) :
   * la flamme s'arrête devant un mur, qu'il soit destructible ou non, et ne
   * compte pas la case du mur.
   */
  cells: Position[];
  /** Murs destructibles qui arrêtent la flamme : ils seront détruits ensuite (`destroyBlock`). */
  destructibleHit: Position[];
}

/** Les quatre branches de la croix. */
const DIRECTIONS: readonly Position[] = [
  { x: 0, y: -1 },
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
];

function isInBounds(map: GameMap, position: Position): boolean {
  return position.x >= 0 && position.x < map.width && position.y >= 0 && position.y < map.height;
}

/**
 * Calcule la zone d'une explosion en croix. Fonction pure : ne modifie ni la
 * carte ni la bombe, et ne détruit rien.
 *
 * Une case absente de `tiles` (grille partielle) est traversée, comme dans le Core.
 */
export function computeBlastZone(map: GameMap, bomb: Pick<Bomb, 'position' | 'range'>): BlastZone {
  const { position, range } = bomb;
  if (!isInBounds(map, position)) {
    return { cells: [], destructibleHit: [] };
  }

  const cells: Position[] = [{ x: position.x, y: position.y }];
  const destructibleHit: Position[] = [];

  for (const direction of DIRECTIONS) {
    for (let step = 1; step <= range; step += 1) {
      const cell: Position = {
        x: position.x + direction.x * step,
        y: position.y + direction.y * step,
      };
      if (!isInBounds(map, cell)) {
        break;
      }

      const tile = map.tiles[cell.y]?.[cell.x];
      if (tile === TileType.WALL) {
        break;
      }
      if (tile === TileType.WALL_DESTRUCTIBLE) {
        destructibleHit.push(cell);
        break;
      }

      cells.push(cell);
    }
  }

  return { cells, destructibleHit };
}

/** Une bombe qui explose, avec sa propre zone (portée et dégâts propres à la bombe). */
export interface ChainedExplosion {
  bomb: Bomb;
  zone: BlastZone;
}

/**
 * Résout la réaction en chaîne : à partir des bombes qui explosent d'elles-mêmes
 * (`triggeredIds`), toute autre bombe touchée par une zone explose à son tour,
 * et ainsi de suite. Une bombe explose au plus une fois, ce qui évite les boucles
 * infinies (deux bombes qui se déclenchent mutuellement).
 *
 * Fonction pure : ne modifie ni la carte ni les bombes. Le résultat est dans
 * l'ordre d'explosion (celles du départ d'abord), et les identifiants inconnus
 * sont ignorés. La zone d'une bombe s'arrête sur les murs, donc un mur coupe aussi
 * la chaîne.
 */
export function resolveChainReaction(
  map: GameMap,
  bombs: readonly Bomb[],
  triggeredIds: readonly string[],
): ChainedExplosion[] {
  const exploded = new Set<string>();
  const queue: Bomb[] = [];
  for (const id of triggeredIds) {
    const bomb = bombs.find((candidate) => candidate.id === id);
    if (bomb && !exploded.has(bomb.id)) {
      exploded.add(bomb.id);
      queue.push(bomb);
    }
  }

  const result: ChainedExplosion[] = [];
  for (let index = 0; index < queue.length; index += 1) {
    const bomb = queue[index];
    const zone = computeBlastZone(map, bomb);
    result.push({ bomb, zone });

    for (const other of bombs) {
      if (!exploded.has(other.id) && zone.cells.some((cell) => samePosition(cell, other.position))) {
        exploded.add(other.id);
        queue.push(other);
      }
    }
  }

  return result;
}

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
 * Calcule les cibles touchées par une explosion et leur applique les dégâts
 * de l'explosion via `applyDamage` (ex. `characterModel.applyDamage`).
 *
 * Une seule source de dégâts : `explosion.damage` (renseigné par `detonate()`),
 * avec `BOMB_DEFAULT_DAMAGE` en repli si le champ est absent.
 * Les cibles non touchées, ou immunisées contre leur propre bombe, sont
 * renvoyées inchangées (même référence).
 */
export function applyExplosionDamage<T extends ExplosionTarget>(
  explosion: Explosion,
  targets: readonly T[],
  isHit: ExplosionHitTest,
  applyDamage: (target: T, amount: number) => T,
  ownerId?: string,
): ExplosionDamageResult<T> {
  const damage = explosion.damage ?? BOMB_DEFAULT_DAMAGE;
  const hitIds = getHitIds(explosion, targets, isHit, ownerId);
  const hitSet = new Set(hitIds);
  return {
    targets: targets.map((target) => (hitSet.has(target.id) ? applyDamage(target, damage) : target)),
    hitIds,
  };
}
