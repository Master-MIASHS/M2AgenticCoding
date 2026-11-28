import type { Explosion } from '../../types/Explosion';
import type { GameState, GameStatus } from '../../types/GameState';
import type { GameMap, Tile } from '../../types/Map';
import { TileType } from '../../types/Map';
import type { Position } from '../../types/Position';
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
 * Sans tuer aussi les ennemis touchés, la victoire solo n'est jamais
 * atteignable en vraie partie (repéré en revue par @LounasBdldso sur #207).
 */
export function resolveGameRules(state: GameState): GameState {
  if (state.status !== 'playing') {
    return state;
  }

  let changed = false;

  const players = state.players.map((player) => {
    if (!player.alive) {
      return player;
    }

    const hitByExplosion = state.explosions.some((explosion) =>
      isHitByExplosion(state.map, explosion, player.position),
    );
    const touchedByEnemy = (state.enemies ?? []).some(
      (enemy) => enemy.alive && samePosition(enemy.position, player.position),
    );

    if (!hitByExplosion && !touchedByEnemy) {
      return player;
    }

    changed = true;
    return { ...player, alive: false };
  });

  const enemies = state.enemies?.map((enemy) => {
    if (
      !enemy.alive ||
      !state.explosions.some((explosion) => isHitByExplosion(state.map, explosion, enemy.position))
    ) {
      return enemy;
    }

    changed = true;
    return { ...enemy, alive: false };
  });

  const survivors = players.filter((player) => player.alive).length;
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

  return { ...state, players, enemies, status };
}
