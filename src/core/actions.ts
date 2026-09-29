import type { Bomb } from '../../types/Bomb';
import type { Direction } from '../../types/Direction';
import type { Explosion } from '../../types/Explosion';
import type { GameState } from '../../types/GameState';
import { TileType } from '../../types/Map';
import type { Player } from '../../types/Player';
import type { Position } from '../../types/Position';

/** Portée par défaut d'une bombe (cases de chaque côté du centre). */
const BOMB_RANGE = 3;
/** Nombre de ticks avant qu'une bombe posée n'explose. */
const BOMB_FUSION = 3;

/** Décalage de case pour chaque direction. */
const OFFSETS: Record<Direction, Position> = {
  up: { x: 0, y: -1 },
  right: { x: 1, y: 0 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
};

/**
 * Une case est marchable si elle est dans les limites de la carte et
 * n'est ni un mur indestructible ni un mur destructible.
 * Une case absente de `tiles` (grille partielle) est considérée marchable.
 */
function isWalkable(state: GameState, pos: Position): boolean {
  if (pos.x < 0 || pos.y < 0 || pos.x >= state.map.width || pos.y >= state.map.height) {
    return false;
  }
  const tile = state.map.tiles[pos.y]?.[pos.x];
  return tile === undefined || tile === TileType.FLOOR || tile === TileType.SPAWN;
}

/**
 * Déplace un joueur d'une case dans la direction donnée.
 * Retourne l'état inchangé si le joueur n'existe pas, est mort,
 * si la partie est finie ou si la case cible est bloquée.
 */
export function movePlayer(state: GameState, playerId: string, direction: Direction): GameState {
  const player = state.players.find((p) => p.id === playerId);
  if (!player || !player.alive || state.status !== 'playing') {
    return state;
  }
  const offset = OFFSETS[direction];
  const next: Position = {
    x: player.position.x + offset.x,
    y: player.position.y + offset.y,
  };
  if (!isWalkable(state, next)) {
    return state;
  }
  const players: Player[] = state.players.map((p) =>
    p.id === playerId ? { ...p, position: next, direction } : p,
  );
  return { ...state, players };
}

/**
 * Pose une bombe sur la case du joueur (si cette case n'a pas déjà
 * une bombe). La bombe explose au bout de BOMB_FUSION ticks.
 */
export function placeBomb(state: GameState, playerId: string): GameState {
  const player = state.players.find((p) => p.id === playerId);
  if (!player || !player.alive || state.status !== 'playing') {
    return state;
  }
  const occupied = state.bombs.some(
    (b) => b.position.x === player.position.x && b.position.y === player.position.y,
  );
  if (occupied) {
    return state;
  }
  const bomb: Bomb = {
    id: `${playerId}-${state.bombs.length}`,
    ownerId: playerId,
    position: { x: player.position.x, y: player.position.y },
    range: BOMB_RANGE,
    timer: BOMB_FUSION,
  };
  return { ...state, bombs: [...state.bombs, bomb] };
}

/**
 * Avance la partie d'un tick : fait décompter les timers des bombes et
 * fait exploser celles qui arrivent à 0. Les explosions sont transitoires :
 * seules celles du tick courant figurent dans l'état retourné.
 */
export function tick(state: GameState): GameState {
  if (state.status !== 'playing') {
    return state;
  }
  const remaining: Bomb[] = [];
  const explosions: Explosion[] = [];
  for (const bomb of state.bombs) {
    if (bomb.timer <= 0) {
      explosions.push({ id: `exp-${bomb.id}`, position: bomb.position, range: bomb.range });
    } else {
      remaining.push({ ...bomb, timer: bomb.timer - 1 });
    }
  }
  return { ...state, bombs: remaining, explosions };
}
