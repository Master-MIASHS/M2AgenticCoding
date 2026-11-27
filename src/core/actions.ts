import type { Bomb } from '../../types/Bomb';
import type { Direction } from '../../types/Direction';
import type { Explosion } from '../../types/Explosion';
import type { GameState } from '../../types/GameState';
import type { GameMap } from '../../types/Map';
import { TileType } from '../../types/Map';
import type { Player } from '../../types/Player';
import type { Position } from '../../types/Position';
import {
  BOMB_DEFAULT_DAMAGE,
  BOMB_DEFAULT_RANGE,
  BOMB_FUSION_TICKS,
  BOMB_MAX_PER_PLAYER,
} from '../objects/config';
import { resolveChainReaction } from '../objects/explosion';
import { canMoveTo, resolveGameRules } from './rules';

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
 * une bombe et si la limite de bombes simultanées n'est pas atteinte).
 * Portée, mèche, dégâts et limite viennent de la config centrale
 * (`objects/config`). Les stats propres au poseur
 * (`Player.bombRange` / `Player.bombCapacity`, #187) ne sont pas encore
 * lues : leur sémantique (valeurs absolues ou bonus) est tranchée dans
 * #193, et le câblage suivra cette décision.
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

  const playerBombs = state.bombs.filter((b) => b.ownerId === playerId).length;
  if (playerBombs >= BOMB_MAX_PER_PLAYER) {
    return state;
  }

  const bomb: Bomb = {
    id: crypto.randomUUID(),
    ownerId: playerId,
    position: { x: player.position.x, y: player.position.y },
    range: BOMB_DEFAULT_RANGE,
    timer: BOMB_FUSION_TICKS,
    damage: BOMB_DEFAULT_DAMAGE,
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
 * Fait exploser une ou plusieurs bombes et toute la réaction en chaîne
 * qu'elles déclenchent, via `resolveChainReaction` (Bombs/Objects, #157) :
 * la chaîne entière est calculée sur la carte de départ (une bombe ne
 * profite pas des murs déjà détruits par une autre dans le même tick),
 * puis tous les murs mous touchés sont détruits d'un coup. Chaque bombe
 * garde sa portée et ses dégâts propres. Pas de dégâts aux joueurs ici,
 * c'est `resolveGameRules` qui s'en charge à partir de `state.explosions`.
 */
function detonate(state: GameState, triggeredIds: string[]): GameState {
  const chain = resolveChainReaction(state.map, state.bombs, triggeredIds);
  if (chain.length === 0) {
    return state;
  }

  const explodedIds = new Set(chain.map(({ bomb }) => bomb.id));
  const destructibleHit = chain.flatMap(({ zone }) => zone.destructibleHit);
  const explosions: Explosion[] = chain.map(({ bomb, zone }) => ({
    id: `exp-${bomb.id}`,
    position: bomb.position,
    range: bomb.range,
    cells: zone.cells,
    damage: bomb.damage,
  }));

  return {
    ...state,
    map: destroyWalls(state.map, destructibleHit),
    bombs: state.bombs.filter((bomb) => !explodedIds.has(bomb.id)),
    explosions: [...state.explosions, ...explosions],
  };
}

/** Fait exploser une bombe précise (et la réaction en chaîne qu'elle déclenche). */
export function resolveExplosion(state: GameState, bombId: string): GameState {
  return detonate(state, [bombId]);
}

/**
 * Avance la partie d'un tick : décompte les timers des bombes, fait
 * exploser en une seule réaction en chaîne toutes celles arrivées à 0, et
 * avance le compteur `tick` (dont certaines stratégies de bots ont besoin,
 * #199). Les explosions sont transitoires : seules celles du tick courant
 * figurent dans l'état retourné. Le déplacement des ennemis (#199 point 2)
 * est piloté depuis l'extérieur (voir #208, Bots) ; les dégâts (explosion
 * et contact) et la fin de manche sont calculés par `resolveGameRules`,
 * appelée en dernier.
 */
export function tick(state: GameState): GameState {
  if (state.status !== 'playing') {
    return state;
  }

  const bombs = state.bombs.map((bomb) => ({ ...bomb, timer: bomb.timer - 1 }));
  const triggeredIds = bombs.filter((bomb) => bomb.timer <= 0).map((bomb) => bomb.id);

  const next = detonate(
    { ...state, bombs, explosions: [], tick: (state.tick ?? 0) + 1 },
    triggeredIds,
  );

  return resolveGameRules(next);
}
