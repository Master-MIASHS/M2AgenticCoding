import type { Explosion } from '../../types/Explosion';
import type { GameState, GameStatus } from '../../types/GameState';
import type { GameMap, Tile } from '../../types/Map';
import { TileType } from '../../types/Map';
import type { Position } from '../../types/Position';

function samePosition(a: Position, b: Position): boolean {
  return a.x === b.x && a.y === b.y;
}

export function isInBounds(map: GameMap, position: Position): boolean {
  return position.x >= 0 && position.x < map.width && position.y >= 0 && position.y < map.height;
}

function blocksMovement(tile: Tile | undefined): boolean {
  return tile === TileType.WALL || tile === TileType.WALL_DESTRUCTIBLE;
}

/** Une bombe posée bloque l'entrée dans sa case, mais pas la sortie de son poseur. */
export function canMoveTo(state: GameState, playerId: string, position: Position): boolean {
  if (!isInBounds(state.map, position)) {
    return false;
  }

  // Une grille partielle est autorisée par le contrat actuel de GameMap.
  if (blocksMovement(state.map.tiles[position.y]?.[position.x])) {
    return false;
  }

  if (state.bombs.some((bomb) => samePosition(bomb.position, position))) {
    return false;
  }

  return !state.players.some(
    (player) => player.alive && player.id !== playerId && samePosition(player.position, position),
  );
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

/** Applique les dégâts des explosions et détermine la fin d'une manche. */
export function resolveGameRules(state: GameState): GameState {
  if (state.status !== 'playing') {
    return state;
  }

  let playerDied = false;
  const players = state.players.map((player) => {
    if (
      !player.alive ||
      !state.explosions.some((explosion) =>
        isHitByExplosion(state.map, explosion, player.position),
      )
    ) {
      return player;
    }

    playerDied = true;
    return { ...player, alive: false };
  });

  const survivors = players.filter((player) => player.alive).length;
  const status: GameStatus =
    state.players.length === 0 ? 'playing' :
    survivors === 0 ? 'lost' :
    state.players.length > 1 && survivors === 1 ? 'won' : 'playing';

  if (!playerDied && status === state.status) {
    return state;
  }

  return { ...state, players, status };
}
