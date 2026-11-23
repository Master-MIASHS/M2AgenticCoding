// Bombs/Objects — pose de bombe (tâche 1.2, issue #89).
//
// Fonctions pures : aucune mutation de l'état. Le Core (src/core/actions.ts)
// les appellera depuis sa `placeBomb` — même pattern que computeBlastZone /
// resolveExplosion (voir issue #29, points 1-5).

import type { Bomb } from '../../types/Bomb';
import type { GameState } from '../../types/GameState';
import type { Player } from '../../types/Player';
import type { Position } from '../../types/Position';
import {
  BOMB_DEFAULT_DAMAGE,
  BOMB_DEFAULT_RANGE,
  BOMB_FUSION_TICKS,
  BOMB_MAX_PER_PLAYER,
} from './config';

/**
 * Stats de bombe d'un personnage (surcharge par ennemi via enemyConfig).
 *
 * Interface locale en attendant le type officiel de Phase-0 sur
 * `types/Player.ts` (`hp`, `bombRange`, `maxBombs` — PR Characters, voir
 * point 6 de #29). Même pattern que les interfaces locales de `characters/`.
 */
export interface BombStats {
  /** Bombes actives simultanées max. Absent = `BOMB_MAX_PER_PLAYER`. */
  maxBombs?: number;
  /** Portée d'explosion. Absente = BOMB_DEFAULT_RANGE. */
  bombRange?: number;
  /** Dégâts d'explosion. Absents = BOMB_DEFAULT_DAMAGE. */
  bombDamage?: number;
}

/**
 * La bombe peut-elle être posée par `ownerId` ?
 *
 * Règles :
 * - le poseur existe et est en vie,
 * - il a strictement moins de bombes actives que sa capacité
 *   (`stats.maxBombs`, défaut `BOMB_MAX_PER_PLAYER`),
 * - sa case n'est déjà occupée par aucune bombe (une bombe par case).
 */
export function canPlaceBomb(
  state: GameState,
  ownerId: string,
  stats: BombStats = {},
): boolean {
  const owner = state.players.find((p) => p.id === ownerId);
  if (!owner || !owner.alive) {
    return false;
  }
  const active = state.bombs.filter((b) => b.ownerId === ownerId).length;
  if (active >= (stats.maxBombs ?? BOMB_MAX_PER_PLAYER)) {
    return false;
  }
  const cellOccupied = state.bombs.some(
    (b) => b.position.x === owner.position.x && b.position.y === owner.position.y,
  );
  return !cellOccupied;
}

/**
 * Construit la bombe posée par `owner` (sur sa case, ou sur `position`
 * si explicitement fournie).
 *
 * - ID unique via `crypto.randomUUID()` — même mécanisme que le Core (#80).
 * - `range` / `damage` copiés des stats du poseur, sinon défauts de la
 *   config (source de vérité unique, voir config.ts).
 * - `timer` initialisé à BOMB_FUSION_TICKS ; le décrémenter est le rôle du
 *   Core dans `tick()` (issue #90, gérée par le Core).
 */
export function createBomb(
  owner: Player,
  position?: Position,
  stats: BombStats = {},
): Bomb {
  return {
    id: crypto.randomUUID(),
    ownerId: owner.id,
    position: position ?? owner.position,
    range: stats.bombRange ?? BOMB_DEFAULT_RANGE,
    damage: stats.bombDamage ?? BOMB_DEFAULT_DAMAGE,
    timer: BOMB_FUSION_TICKS,
    bombType: 'normal',
  };
}
