import type { Explosion } from '../../types/Explosion';
import type { GameState, GameStatus } from '../../types/GameState';
import type { GameMap, Tile } from '../../types/Map';
import { TileType } from '../../types/Map';
import type { DeathCause, Player } from '../../types/Player';
import type { Position } from '../../types/Position';
import type { BotEntity } from '../../types/BotStrategy';
import { applyDamage, type Character } from '../characters/characterModel';
import { BOMB_DEFAULT_DAMAGE, INVINCIBILITY_MS, TRAP_OWNER_ID } from '../objects/config';
import { applyExplosionDamage, computeBlastZone } from '../objects/explosion';
import { samePosition } from '../shared/position';
import { creditStat } from './stats';

export function isInBounds(map: GameMap, position: Position): boolean {
  return position.x >= 0 && position.x < map.width && position.y >= 0 && position.y < map.height;
}

function blocksMovement(tile: Tile | undefined, canPassDestructible = false): boolean {
  // Le mur SOLIDE bloque toujours, avec ou sans capacité.
  if (tile === TileType.WALL) {
    return true;
  }
  // Un mur destructible bloque tout le monde, sauf qui peut le traverser
  // (voir `canPassDestructibleWall`) : il entre dans la case SANS détruire
  // le mur.
  return tile === TileType.WALL_DESTRUCTIBLE && !canPassDestructible;
}

export interface CanMoveToOptions {
  /** Bloqué par un joueur vivant sur la case cible (défaut : oui, comportement historique). */
  blockedByPlayers?: boolean;
  /** Bloqué par un ennemi vivant sur la case cible (défaut : non, un joueur peut marcher sur un ennemi). */
  blockedByEnemies?: boolean;
}

/**
 * Peut-on entrer dans un mur destructible (sans le détruire) ?
 * - un joueur qui a la capacité `canPassDestructible` (boost wall-pass,
 *   discussion #6) ;
 * - un ennemi VIVANT dont l'entité porte `can_pass_through_destructible_wall`
 *   (le Ghost, voir `enemyConfig`), lue sur `BotEntity.abilities` comme
 *   `is_immune_to_own_explosion` dans `resolveGameRules`.
 */
function canPassDestructibleWall(state: GameState, moverId: string): boolean {
  const player = state.players.find((p) => p.id === moverId);
  if (player) {
    return player.abilities?.canPassDestructible === true;
  }
  const enemy = state.enemies?.find((candidate) => candidate.id === moverId);
  return enemy?.alive === true && enemy.abilities.includes('can_pass_through_destructible_wall');
}

/**
 * Collisions d'un déplacement vers `position` :
 * - mur solide et hors carte : bloquent tout le monde ;
 * - mur destructible : bloque, sauf capacité (voir `canPassDestructibleWall`) ;
 * - bombe : ne bloque jamais un joueur (il traverse toutes les bombes,
 *   décision de jeu actée), bloque toujours un ennemi ;
 * - joueurs / ennemis vivants : selon les options ci-dessous.
 *
 * Par défaut, pensé pour un joueur (`movePlayer`) : bloqué par les autres
 * joueurs vivants, jamais par les ennemis — un joueur peut marcher sur un
 * ennemi pour initier le contact. `moveEnemy` inverse les deux options
 * (#232) : un ennemi doit pouvoir entrer sur la case d'un joueur vivant
 * pour l'attraper, mais pas superposer un autre ennemi.
 */
export function canMoveTo(
  state: GameState,
  moverId: string,
  position: Position,
  options: CanMoveToOptions = {},
): boolean {
  const blockedByPlayers = options.blockedByPlayers ?? true;
  const blockedByEnemies = options.blockedByEnemies ?? false;

  if (!isInBounds(state.map, position)) {
    return false;
  }

  // Une grille partielle est autorisée par le contrat actuel de GameMap.
  const tile = state.map.tiles[position.y]?.[position.x];
  const player = state.players.find((p) => p.id === moverId);
  if (blocksMovement(tile, canPassDestructibleWall(state, moverId))) {
    return false;
  }

  // Décision de jeu actée : un joueur traverse toutes les bombes (la sienne
  // comme celles des autres). Tout autre déplaceur (ennemi) est bloqué.
  if (!player && state.bombs.some((bomb) => samePosition(bomb.position, position))) {
    return false;
  }

  if (
    blockedByPlayers &&
    state.players.some(
      (player) => player.alive && player.id !== moverId && samePosition(player.position, position),
    )
  ) {
    return false;
  }

  if (
    blockedByEnemies &&
    (state.enemies ?? []).some(
      (enemy) => enemy.alive && enemy.id !== moverId && samePosition(enemy.position, position),
    )
  ) {
    return false;
  }

  return true;
}

/** Lit les cases enregistrées, ou calcule la zone avec computeBlastZone pour les anciens appels. */
export function isHitByExplosion(map: GameMap, explosion: Explosion, position: Position): boolean {
  if (!isInBounds(map, position)) {
    return false;
  }

  // La zone enregistrée reste valide même si la carte change après l'explosion.
  const cells = explosion.cells ?? computeBlastZone(map, explosion).cells;
  return cells.some((cell) => samePosition(cell, position));
}

/**
 * Applique les dégâts des explosions (joueurs et ennemis) et du contact
 * avec un ennemi vivant, puis détermine la fin d'une manche :
 * - multijoueur : le dernier survivant gagne (inchangé) ;
 * - solo (#199) : le joueur gagne s'il survit et élimine tous les ennemis
 *   chargés. Une partie sans ennemi (`enemies` vide ou absent) ne peut pas
 *   être gagnée par cette règle — seulement perdue si le joueur meurt.
 *
 * Dégâts d'explosion (#183 point 1), appliqués explosion par explosion
 * (cumul dans le tick) via `applyExplosionDamage` (Bombs/Objects, #153) :
 * - un joueur avec un modèle de vie (`health`/`maxHealth`, #149/#187)
 *   subit de vrais dégâts sur `health` via `applyDamage` (bornée à 0,
 *   mort à 0 PV). NB : `applyDamage` ne consomme PAS `shield` —
 *   l'absorption par le bouclier n'est pas implémentée dans le mécanisme
 *   partagé (#149) et reste une décision de jeu à trancher (Characters) ;
 * - un joueur SANS modèle de vie garde le comportement historique :
 *   mort instantanée (aucun changement pour les états existants) ;
 * - un ennemi perd dans son `stats.hp` (table de design, ex. Gardien 2 PV :
 *   une bombe de 1 dégât le blesse sans le tuer) et meurt à 0 ; sa vie n'est
 *   pas dans le modèle `Character` (`health`), donc `applyDamage` ne s'y
 *   applique pas — mêmes règles (borne à 0, mort à 0) sur `stats.hp` ;
 * - un ennemi doté de `is_immune_to_own_explosion` (Bomber) ignore les
 *   explosions de sa propre bombe (`explosion.ownerId`) ; un joueur n'a pas
 *   cette immunité (décision de jeu à trancher, voir la PR).
 *
 * Une même explosion ne blesse une même entité qu'UNE FOIS : les entités
 * déjà blessées sont tracées dans `explosion.damagedIds`, mis à jour ici.
 * Sans ce garde-fou, chaque relance des règles (movePlayer, moveEnemy,
 * pilote des ennemis) pendant que l'explosion est encore dans l'état
 * réappliquerait les dégâts. Une entité qui ENTRE dans le souffle d'une
 * explosion active est blessée (contrat des bots, test driver) — c'est son
 * premier dégât pour cette explosion, donc il est appliqué.
 *
 * Invincibilité (décision de jeu actée) : chaque dégât d'explosion ou de
 * contact pose `invincibleMs = INVINCIBILITY_MS` (décrémenté par
 * `advanceTime`) ; tant qu'il est > 0, aucun dégât — y compris d'une
 * seconde explosion du même tick (plus de cumul).
 *
 * Contact avec un ennemi vivant : -1 PV pour un joueur avec un modèle de
 * vie, une fois par nouveau contact (voir `resolveContact`) ; un joueur
 * sans modèle de vie meurt sur le coup (comportement historique).
 *
 * Un joueur qui meurt ici reçoit `deathCause` (`'explosion'`, `'trap'` pour
 * une bombe de caisse piégée, `'enemy'` au contact) et `deathSourceId`
 * (`Explosion.ownerId` ou id de l'ennemi). Un ennemi tué par une explosion
 * est crédité au propriétaire de la bombe dans `stats.enemiesKilled` (si suivi).
 *
 * Sans tuer aussi les ennemis touchés, la victoire solo n'est jamais
 * atteignable en vraie partie (repéré en revue par @LounasBdldso sur #207).
 */
function isInvincible(player: Player): boolean {
  return (player.invincibleMs ?? 0) > 0;
}

/**
 * Pose la cause de la mort (`Player.deathCause`) sur un joueur qui vient de
 * mourir ; un joueur vivant est retourné tel quel.
 */
function withDeathCause(player: Player, cause: DeathCause, sourceId: string | undefined): Player {
  if (player.alive) {
    return player;
  }
  const dead: Player = { ...player, deathCause: cause };
  if (sourceId === undefined) {
    delete dead.deathSourceId;
  } else {
    dead.deathSourceId = sourceId;
  }
  return dead;
}

/** Cause de mort d'une explosion : caisse piégée ou bombe ordinaire. */
function explosionDeathCause(explosion: Explosion): DeathCause {
  return explosion.ownerId === TRAP_OWNER_ID ? 'trap' : 'explosion';
}

function sameIds(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id) => b.includes(id));
}

/**
 * Contact d'un joueur avec les ennemis vivants de sa case :
 * - un joueur SANS modèle de vie (`health`/`maxHealth`) meurt sur le coup,
 *   comme historiquement (anciens états, scénarios RL) ;
 * - sinon, un ennemi qui n'était PAS dans `touchingEnemyIds` lors de la
 *   résolution précédente retire 1 PV (`applyDamage`), sauf si le joueur
 *   est invincible ; un dégât pose `invincibleMs = INVINCIBILITY_MS`.
 *   Il y a au plus un dégât par passage (l'invincibilité posée protège
 *   des autres nouveaux ennemis de la case).
 * `touchingEnemyIds` est mis à jour à l'ensemble courant (omis s'il est
 * vide) : un même ennemi ne reblesse qu'après séparation puis nouveau
 * contact, même une fois l'invincibilité terminée. Retourne le même
 * joueur si rien ne change.
 */
function resolveContact(player: Player, enemies: readonly BotEntity[]): Player {
  if (!player.alive) {
    return player;
  }
  const touching = enemies
    .filter((enemy) => enemy.alive && samePosition(enemy.position, player.position))
    .map((enemy) => enemy.id);

  if (player.health === undefined || player.maxHealth === undefined) {
    return touching.length > 0 ? withDeathCause({ ...player, alive: false }, 'enemy', touching[0]) : player;
  }

  const previous = player.touchingEnemyIds ?? [];
  let next = player;
  const newcomer = touching.find((id) => !previous.includes(id));
  if (!isInvincible(player) && newcomer !== undefined) {
    const damaged = applyDamage(player as Character, 1);
    next = withDeathCause({ ...damaged, invincibleMs: INVINCIBILITY_MS }, 'enemy', newcomer);
  }
  if (!sameIds(previous, touching)) {
    next = { ...next, touchingEnemyIds: touching.length > 0 ? touching : undefined };
  }
  return next;
}

export function resolveGameRules(state: GameState): GameState {
  if (state.status !== 'playing') {
    return state;
  }

  let changed = false;

  const isHit = (explosion: Explosion, position: Position) =>
    isHitByExplosion(state.map, explosion, position);

  // Explosion id -> entités qui ont déjà reçu ses dégâts (graine :
  // `damagedIds` de l'état, mises à jour au fil de ce passage).
  const damagedBy = new Map<string, Set<string>>(
    state.explosions.map((explosion) => [explosion.id, new Set(explosion.damagedIds ?? [])]),
  );
  const alreadyDamaged = (explosionId: string, entityId: string) =>
    damagedBy.get(explosionId)?.has(entityId) ?? false;
  const markDamaged = (explosionId: string, entityId: string) => {
    damagedBy.get(explosionId)?.add(entityId);
  };

  let players = state.players;
  for (const explosion of state.explosions) {
    const before = players;
    const { targets } = applyExplosionDamage(
      explosion,
      before,
      isHit,
      (player, amount) => {
        // Une fois par explosion par entité, et jamais un joueur mort.
        if (!player.alive || alreadyDamaged(explosion.id, player.id)) {
          return player;
        }
        const cause = explosionDeathCause(explosion);
        if (player.health === undefined || player.maxHealth === undefined) {
          return withDeathCause({ ...player, alive: false }, cause, explosion.ownerId);
        }
        // Invincible (dégât récent) : aucun dégât, explosion non marquée.
        if (isInvincible(player)) {
          return player;
        }
        const damaged = applyDamage(player as Character, amount);
        return damaged === player
          ? player
          : withDeathCause({ ...damaged, invincibleMs: INVINCIBILITY_MS }, cause, explosion.ownerId);
      },
    );
    for (let index = 0; index < targets.length; index += 1) {
      if (targets[index] !== before[index]) {
        markDamaged(explosion.id, targets[index].id);
        changed = true;
      }
    }
    players = targets;
  }

  // Contact (voir `resolveContact`). Les ennemis sont évalués AVANT les
  // dégâts d'explosion du tick, comme historiquement (un ennemi tué par le
  // souffle ce tick compte encore).
  const playersAfterContact = players.map((player) => {
    const next = resolveContact(player, state.enemies ?? []);
    if (next !== player) {
      changed = true;
    }
    return next;
  });

  // Ennemis tués par une explosion : crédités au propriétaire de la bombe
  // (`stats.enemiesKilled`, si les statistiques sont suivies).
  let stats = state.stats;
  const enemies = state.enemies?.map((enemy) => {
    if (!enemy.alive) {
      return enemy;
    }

    const immuneToOwnExplosion = enemy.abilities.includes('is_immune_to_own_explosion');
    let current = enemy;
    for (const explosion of state.explosions) {
      if (!isHit(explosion, current.position)) {
        continue;
      }
      if (immuneToOwnExplosion && explosion.ownerId === enemy.id) {
        continue;
      }
      if (alreadyDamaged(explosion.id, enemy.id)) {
        continue;
      }
      const hp = Math.max(0, current.stats.hp - (explosion.damage ?? BOMB_DEFAULT_DAMAGE));
      current = { ...current, stats: { ...current.stats, hp }, alive: hp > 0 };
      markDamaged(explosion.id, enemy.id);
      changed = true;
      if (!current.alive) {
        stats = creditStat(stats, 'enemiesKilled', explosion.ownerId, state.players);
        break;
      }
    }
    return current;
  });

  // Les explosions repartent dans l'état avec leur garde-fou à jour.
  const explosions = state.explosions.map((explosion) => {
    const damaged = damagedBy.get(explosion.id);
    return damaged ? { ...explosion, damagedIds: [...damaged] } : explosion;
  });

  const survivors = playersAfterContact.filter((player) => player.alive).length;
  const enemyList = enemies ?? [];
  const soloVictory =
    state.players.length === 1 &&
    survivors === 1 &&
    enemyList.length > 0 &&
    enemyList.every((enemy) => !enemy.alive);

  const status: GameStatus =
    state.players.length === 0 ? 'playing' :
    survivors === 0 ? 'lost' :
    state.players.length > 1 && survivors === 1 ? 'won' :
    soloVictory ? 'won' : 'playing';

  if (!changed && status === state.status) {
    return state;
  }

  return {
    ...state,
    players: playersAfterContact,
    enemies,
    explosions,
    status,
    ...(stats !== state.stats ? { stats } : {}),
  };
}
