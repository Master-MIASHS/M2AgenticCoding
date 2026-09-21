import type { Direction } from '../../types/Direction';
import type { GameState } from '../../types/GameState';
import type { Position } from '../../types/Position';
import { TileType } from '../../types/Map';

const DIRECTION_OFFSETS: Record<Direction, Position> = {
  UP: { x: 0, y: -1 },
  DOWN: { x: 0, y: 1 },
  LEFT: { x: -1, y: 0 },
  RIGHT: { x: 1, y: 0 },
};

function isWalkable(state: GameState, position: Position): boolean {
  if (
    position.x < 0 ||
    position.x >= state.map.width ||
    position.y < 0 ||
    position.y >= state.map.height
  ) {
    return false;
  }

  const tile = state.map.tiles[position.y]?.[position.x];
  return tile === TileType.FLOOR || tile === TileType.SPAWN;
}

/**
 * Déplace un joueur d'une case cardinale si la case cible est accessible.
 *
 * L'action est pure : elle retourne un nouvel état et ne modifie jamais
 * l'état reçu. Une tentative invalide (joueur absent/inactif, mur ou sortie
 * de grille) laisse l'état strictement inchangé.
 */
export function movePlayer(
  state: GameState,
  playerId: string,
  direction: Direction,
): GameState {
  const player = state.players.find((candidate) => candidate.id === playerId);

  if (!player || !player.alive) {
    return state;
  }

  const offset = DIRECTION_OFFSETS[direction];
  const nextPosition = {
    x: player.position.x + offset.x,
    y: player.position.y + offset.y,
  };

  if (!isWalkable(state, nextPosition)) {
    return state;
  }

  return {
    ...state,
    players: state.players.map((candidate) =>
      candidate.id === playerId
        ? { ...candidate, position: nextPosition, direction }
        : candidate,
    ),
  };
}
