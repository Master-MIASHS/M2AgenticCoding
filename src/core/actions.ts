import type { Bomb } from '../../types/Bomb';
import type { Direction } from '../../types/Direction';
import type { Explosion } from '../../types/Explosion';
import type { GameState } from '../../types/GameState';
import type { GameMap } from '../../types/Map';
import { TileType } from '../../types/Map';
import type { Player } from '../../types/Player';
import type { Position } from '../../types/Position';
import { computeBlastZone } from '../objects/explosion';
import { canMoveTo, resolveGameRules } from './rules';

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
 * Déplace un joueur d'une case dans la direction donnée.
 * Retourne l'état inchangé si le joueur n'existe pas, est mort,
 * si la partie est finie ou si la case cible est bloquée. Les collisions
 * sont définies dans rules.ts.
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
  if (!canMoveTo(state, playerId, next)) {
    return state;
  }
  const players: Player[] = state.players.map((p) =>
    p.id === playerId ? { ...p, position: next, direction } : p,
  );
  return resolveGameRules({ ...state, players });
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
    id: crypto.randomUUID(),
    ownerId: playerId,
    position: { x: player.position.x, y: player.position.y },
    range: BOMB_RANGE,
    timer: BOMB_FUSION,
  };
  return { ...state, bombs: [...state.bombs, bomb] };
}

/**
 * Détruit les murs mous listés (`destructibleHit` de `computeBlastZone`) :
 * remplace chaque case par `FLOOR`. `destroyBlock` (#91) n'existe pas
 * encore côté Bombs/Objects ; cette fonction tient sa place en attendant,
 * sans rien exposer de plus que ce que fera cette future fonction.
 */
function destroyWalls(map: GameMap, positions: Position[]): GameMap {
  const tiles = map.tiles.map((row) => [...row]);

  for (const position of positions) {
    if (tiles[position.y]?.[position.x] === TileType.WALL_DESTRUCTIBLE) {
      tiles[position.y][position.x] = TileType.FLOOR;
    }
  }

  return { ...map, tiles };
}

/**
 * Fait exploser une bombe : calcule la zone touchée via `computeBlastZone`
 * (Bombs/Objects, #82), détruit les murs mous qui l'ont arrêtée, retire la
 * bombe et enregistre l'explosion (avec `cells`, voir #106 — pas de dégâts
 * aux joueurs ici, c'est `resolveGameRules` qui s'en charge à partir de
 * `state.explosions`). Les autres bombes présentes dans `cells` voient leur
 * timer ramené à 0 : `tick()` les fera exploser à leur tour, réalisant la
 * réaction en chaîne au même tick.
 */
export function resolveExplosion(state: GameState, bombId: string): GameState {
  const bomb = state.bombs.find((b) => b.id === bombId);
  if (!bomb) {
    return state;
  }

  const { cells, destructibleHit } = computeBlastZone(state.map, bomb);
  const isHit = (position: Position) =>
    cells.some((cell) => cell.x === position.x && cell.y === position.y);

  const explosion: Explosion = {
    id: `exp-${bomb.id}`,
    position: bomb.position,
    range: bomb.range,
    cells,
    damage: bomb.damage,
  };

  return {
    ...state,
    map: destroyWalls(state.map, destructibleHit),
    bombs: state.bombs
      .filter((candidate) => candidate.id !== bombId)
      .map((candidate) => (isHit(candidate.position) ? { ...candidate, timer: 0 } : candidate)),
    explosions: [...state.explosions, explosion],
  };
}

/**
 * Avance la partie d'un tick : fait décompter les timers des bombes et
 * fait exploser celles qui arrivent à 0, en cascade (réaction en chaîne
 * résolue dans le même tick). Les explosions sont transitoires : seules
 * celles du tick courant figurent dans l'état retourné.
 */
export function tick(state: GameState): GameState {
  if (state.status !== 'playing') {
    return state;
  }

  let next: GameState = {
    ...state,
    bombs: state.bombs.map((bomb) => ({ ...bomb, timer: bomb.timer - 1 })),
    explosions: [],
  };

  let exploding = next.bombs.find((bomb) => bomb.timer <= 0);
  while (exploding) {
    next = resolveExplosion(next, exploding.id);
    exploding = next.bombs.find((bomb) => bomb.timer <= 0);
  }

  return resolveGameRules(next);
}
