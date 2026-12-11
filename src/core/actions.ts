import type { Bomb } from '../../types/Bomb';
import type { Direction } from '../../types/Direction';
import type { Explosion } from '../../types/Explosion';
import type { GameState } from '../../types/GameState';
import type { GameMap } from '../../types/Map';
import { TileType } from '../../types/Map';
import type { Player } from '../../types/Player';
import type { Item } from '../../types/Item';
import type { Position } from '../../types/Position';
import { createRng } from '../generation/rng';
import { resolveChainReaction } from '../objects/explosion';
import { BOMB_DEFAULT_RANGE, BOMB_MAX_PER_PLAYER } from '../objects/config';
import { maybeDropItem } from '../objects/itemDrop';
import { canMoveTo, resolveGameRules } from './rules';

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
 * Déplace un ennemi d'une case dans la direction donnée (#232). Symétrique
 * à `movePlayer`, à une différence près : un ennemi peut entrer sur la
 * case d'un joueur vivant pour initier le contact (sans ça, seul le
 * joueur pouvait attaquer en marchant sur un ennemi), mais ne peut pas en
 * superposer un autre. Retourne l'état inchangé si l'ennemi n'existe pas,
 * est mort, si la partie est finie ou si la case cible est bloquée.
 */
export function moveEnemy(state: GameState, enemyId: string, direction: Direction): GameState {
  const enemy = state.enemies?.find((candidate) => candidate.id === enemyId);
  if (!enemy || !enemy.alive || state.status !== 'playing') {
    return state;
  }
  const offset = OFFSETS[direction];
  const next: Position = {
    x: enemy.position.x + offset.x,
    y: enemy.position.y + offset.y,
  };
  if (!canMoveTo(state, enemyId, next, { blockedByPlayers: false, blockedByEnemies: true })) {
    return state;
  }
  const enemies = state.enemies!.map((candidate) =>
    candidate.id === enemyId ? { ...candidate, position: next } : candidate,
  );
  return resolveGameRules({ ...state, enemies });
}

/**
 * Pose une bombe sur la case du joueur (si cette case n'a pas déjà
 * une bombe). La bombe explose au bout de BOMB_FUSION ticks.
 *
 * Portée et nombre de bombes simultanées viennent des stats du poseur,
 * valeurs absolues modifiées par les boosts ramassés (`range_up`,
 * `bomb_up`) ; absentes, la config Bombs/Objects s'applique
 * (`objects/config.ts`) : `bombRange ?? BOMB_DEFAULT_RANGE` et
 * `bombCapacity ?? BOMB_MAX_PER_PLAYER`. Une bombe déjà posée garde sa
 * portée, même si le joueur gagne un boost ensuite.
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
  const capacity = player.bombCapacity ?? BOMB_MAX_PER_PLAYER;
  const placed = state.bombs.filter((b) => b.ownerId === playerId).length;
  if (placed >= capacity) {
    return state;
  }
  const bomb: Bomb = {
    id: crypto.randomUUID(),
    ownerId: playerId,
    position: { x: player.position.x, y: player.position.y },
    range: player.bombRange ?? BOMB_DEFAULT_RANGE,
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
    ownerId: bomb.ownerId,
  }));

  // Apparition d'items : chaque mur détruit a une chance de lâcher un item
  // (Bombs/Objects, #93). Le PRNG est seedé par le tick pour être
  // déterministe (même partie → mêmes drops).
  const rng = createRng((state.tick ?? 0) + 1);
  const droppedItems: Item[] = [];
  const seenWalls = new Set<string>();
  for (const position of destructibleHit) {
    const key = `${position.x},${position.y}`;
    if (seenWalls.has(key)) {
      continue;
    }
    seenWalls.add(key);
    if (state.map.tiles[position.y]?.[position.x] === TileType.WALL_DESTRUCTIBLE) {
      const item = maybeDropItem(crypto.randomUUID(), position, rng);
      if (item) {
        droppedItems.push(item);
      }
    }
  }

  return {
    ...state,
    map: destroyWalls(state.map, destructibleHit),
    bombs: state.bombs.filter((bomb) => !explodedIds.has(bomb.id)),
    explosions: [...state.explosions, ...explosions],
    items: [...(state.items ?? []), ...droppedItems],
  };
}

/** Fait exploser une bombe précise (et la réaction en chaîne qu'elle déclenche). */
export function resolveExplosion(state: GameState, bombId: string): GameState {
  return detonate(state, [bombId]);
}

/**
 * Fait vivre les capacités temporaires des JOUEURS (boosts appliqués avec
 * une `duration`, ex. wall-pass) : chaque timer de `Player.abilityTimers`
 * décrémente d'un tick ; à 0, la capacité est désactivée
 * (`abilities[clé] = false`) et sa clé retirée de la table. Immutabilité
 * stricte : les joueurs sans timer sont retournés tels quels, les autres
 * sous forme de nouveaux objets. Les ennemis ne sont pas touchés : leurs
 * capacités (BotEntity) viennent de `enemyConfig` et sont permanentes.
 */
function tickAbilityTimers(players: Player[]): Player[] {
  return players.map((player) => {
    const timers = player.abilityTimers;
    if (!timers || Object.keys(timers).length === 0) {
      return player;
    }

    const remaining: Record<string, number> = {};
    const expired: string[] = [];
    for (const [key, ticksLeft] of Object.entries(timers)) {
      const left = ticksLeft - 1;
      if (left > 0) {
        remaining[key] = left;
      } else {
        expired.push(key);
      }
    }

    const abilities = { ...player.abilities };
    for (const key of expired) {
      abilities[key] = false;
    }

    return {
      ...player,
      // Une table vide est omise : « absente » = aucune capacité temporaire.
      abilityTimers: Object.keys(remaining).length > 0 ? remaining : undefined,
      abilities,
    };
  });
}

/**
 * Avance la partie d'un tick : décompte les timers des bombes, fait
 * exploser en une seule réaction en chaîne toutes celles arrivées à 0,
 * décompte les timers des capacités temporaires des joueurs (voir
 * `tickAbilityTimers`), et avance le compteur `tick` (dont certaines
 * stratégies de bots ont besoin, #199). Les explosions sont transitoires :
 * seules celles du tick courant figurent dans l'état retourné. Le
 * déplacement des ennemis (#199 point 2) est piloté depuis l'extérieur
 * (voir #208, Bots) ; les dégâts (explosion et contact) et la fin de manche
 * sont calculés par `resolveGameRules`, appelée en dernier.
 */
export function tick(state: GameState): GameState {
  if (state.status !== 'playing') {
    return state;
  }

  const bombs = state.bombs.map((bomb) => ({ ...bomb, timer: bomb.timer - 1 }));
  const triggeredIds = bombs.filter((bomb) => bomb.timer <= 0).map((bomb) => bomb.id);
  const players = tickAbilityTimers(state.players);

  const next = detonate(
    { ...state, bombs, players, explosions: [], tick: (state.tick ?? 0) + 1 },
    triggeredIds,
  );

  return resolveGameRules(next);
}
