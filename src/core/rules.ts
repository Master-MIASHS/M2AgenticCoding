import type { Explosion } from '../../types/Explosion';
import type { GameState, GameStatus } from '../../types/GameState';
import type { GameMap, Tile } from '../../types/Map';
import { TileType } from '../../types/Map';
import type { Position } from '../../types/Position';
import { applyDamage, type Character } from '../characters/characterModel';
import { BOMB_DEFAULT_DAMAGE } from '../objects/config';
import { applyExplosionDamage } from '../objects/explosion';
import { samePosition } from '../shared/position';

export function isInBounds(map: GameMap, position: Position): boolean {
  return position.x >= 0 && position.x < map.width && position.y >= 0 && position.y < map.height;
}

function blocksMovement(tile: Tile | undefined, canPassDestructible = false): boolean {
  // Le mur SOLIDE bloque toujours, avec ou sans capacité.
  if (tile === TileType.WALL) {
    return true;
  }
  // Un mur destructible bloque tout le monde, sauf un joueur qui a la
  // capacité `canPassDestructible` (boost wall-pass, discussion #6) : il
  // entre dans la case SANS détruire le mur. Le Ghost a la même capacité
  // sur sa fiche (`enemyConfig`), mais le pilote des bots la masque en
  // jeu tant que le Core ne l'honore que pour les joueurs (voir
  // CAPACITES_NON_HONOREES_PAR_LE_CORE dans bots/driver.ts).
  return tile === TileType.WALL_DESTRUCTIBLE && !canPassDestructible;
}

export interface CanMoveToOptions {
  /** Bloqué par un joueur vivant sur la case cible (défaut : oui, comportement historique). */
  blockedByPlayers?: boolean;
  /** Bloqué par un ennemi vivant sur la case cible (défaut : non, un joueur peut marcher sur un ennemi). */
  blockedByEnemies?: boolean;
}

/**
 * Une bombe posée bloque l'entrée dans sa case, mais pas la sortie de son poseur.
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
  if (blocksMovement(tile, player?.abilities?.canPassDestructible === true)) {
    return false;
  }

  if (state.bombs.some((bomb) => samePosition(bomb.position, position))) {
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

/** Utilise les cases calculées si présentes, sinon une croix bloquée par les murs. */
export function isHitByExplosion(map: GameMap, explosion: Explosion, position: Position): boolean {
  if (!isInBounds(map, position)) {
    return false;
  }

  // La zone enregistrée reste valide même si la carte change après l'explosion.
  if (explosion.cells !== undefined) {
    return explosion.cells.some((cell) => samePosition(cell, position));
  }

  const dx = position.x - explosion.position.x;
  const dy = position.y - explosion.position.y;
  if (dx !== 0 && dy !== 0) {
    return false;
  }

  const distance = Math.abs(dx) + Math.abs(dy);
  if (distance > explosion.range) {
    return false;
  }

  const stepX = Math.sign(dx);
  const stepY = Math.sign(dy);
  for (let step = 1; step <= distance; step += 1) {
    const x = explosion.position.x + stepX * step;
    const y = explosion.position.y + stepY * step;
    if (blocksMovement(map.tiles[y]?.[x])) {
      return false;
    }
  }

  return true;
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
 * Le contact avec un ennemi vivant tue le joueur sur le coup, inchangé
 * (les dégâts de contact via `stats.damage` sont une décision à venir).
 *
 * Sans tuer aussi les ennemis touchés, la victoire solo n'est jamais
 * atteignable en vraie partie (repéré en revue par @LounasBdldso sur #207).
 */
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
        if (player.health === undefined || player.maxHealth === undefined) {
          return { ...player, alive: false };
        }
        return applyDamage(player as Character, amount);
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

  // Contact : un joueur vivant sur la case d'un ennemi vivant meurt sur le
  // coup. L'ennemi est évalué AVANT les dégâts d'explosion du tick, comme
  // historiquement (un ennemi tué par le souffle ce tick compte encore).
  const playersAfterContact = players.map((player) => {
    if (
      player.alive &&
      (state.enemies ?? []).some(
        (enemy) => enemy.alive && samePosition(enemy.position, player.position),
      )
    ) {
      changed = true;
      return { ...player, alive: false };
    }
    return player;
  });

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

  return { ...state, players: playersAfterContact, enemies, explosions, status };
}
