import type { Bomb } from '../../types/Bomb';
import type { Direction } from '../../types/Direction';
import type { Effect } from '../../types/Effect';
import type { Explosion } from '../../types/Explosion';
import type { GameState, RemovedItem } from '../../types/GameState';
import type { GameMap } from '../../types/Map';
import { TileType } from '../../types/Map';
import type { Player } from '../../types/Player';
import type { Item } from '../../types/Item';
import type { Position } from '../../types/Position';
import { createRng } from '../generation/rng';
import { resolveChainReaction } from '../objects/explosion';
import {
  BOMB_DEFAULT_DAMAGE,
  BOMB_DEFAULT_RANGE,
  BOMB_FUSION_TICKS,
  BOMB_MAX_PER_PLAYER,
  ITEM_DESPAWN_TICKS,
  PLAYER_MAX_HEALTH,
  TRAP_BOMB_FUSE_TICKS,
  TRAP_OWNER_ID,
} from '../objects/config';
import { dropGuaranteedItem, maybeDropItem } from '../objects/itemDrop';
import { canMoveTo, resolveGameRules } from './rules';
import { creditStat } from './stats';
import { applySuddenDeath, concludeSuddenDeath } from './suddenDeath';
import { applyEffect, type Character } from '../characters/characterModel';
import { collectItems } from '../objects/items';
import { samePosition } from '../shared/position';

/** Décalage de case pour chaque direction. */
const OFFSETS: Record<Direction, Position> = {
  up: { x: 0, y: -1 },
  right: { x: 1, y: 0 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
};

/**
 * Applique l'effet d'un item ramassé à un joueur via `applyEffect`
 * (Characters, #149), en ne complétant QUE la stat dont l'effet a besoin
 * avec sa valeur de départ de `objects/config.ts` — sinon « portée +1 »
 * partirait de 0 et donnerait une portée de 1. Un boost ne donne donc
 * jamais de PV, et un cœur ne touche pas aux stats de bombe.
 *
 * Cœur : soigne dans la limite de `maxHealth` (`PLAYER_MAX_HEALTH` si
 * absente), PV courants absents = PV pleins, et ne fait JAMAIS baisser les
 * PV (un joueur déjà au-dessus du plafond les garde).
 *
 * Vitesse et bouclier avec une `duration` (`speed_up`, `shield`) sont
 * TEMPORAIRES : la valeur d'avant le boost est gardée dans `boostBase` et
 * `boostTimers` reçoit la durée ; `tickBoostTimers` restaure la stat à
 * l'expiration. Re-ramasser un boost déjà actif ne cumule pas : seule la
 * durée est rafraîchie (remise à `duration`), la stat ne bouge pas.
 */
function applyItemEffect(player: Player, effect: Effect): Player {
  if (
    (effect.stat === 'speed' || effect.stat === 'shield') &&
    typeof effect.duration === 'number' &&
    Number.isFinite(effect.duration) &&
    effect.duration > 0
  ) {
    const stat = effect.stat;
    const boostTimers = { ...player.boostTimers, [stat]: effect.duration };
    if (player.boostTimers?.[stat] !== undefined) {
      return { ...player, boostTimers };
    }
    const base = stat === 'speed' ? player.speed : (player.shield ?? 0);
    return {
      ...applyStatEffect(player, effect),
      boostTimers,
      boostBase: { ...player.boostBase, [stat]: base },
    };
  }
  return applyStatEffect(player, effect);
}

/** Applique un effet sans gestion de durée (voir `applyItemEffect`). */
function applyStatEffect(player: Player, effect: Effect): Player {
  const { health, maxHealth } = player;
  if (effect.stat === 'health') {
    const cap = maxHealth ?? PLAYER_MAX_HEALTH;
    const before = health ?? cap;
    const healed = applyEffect({ ...player, health: before, maxHealth: cap }, effect);
    return { ...healed, health: Math.max(before, healed.health) };
  }

  const filled: Player = { ...player };
  if (effect.stat === 'bombRange') {
    filled.bombRange = player.bombRange ?? BOMB_DEFAULT_RANGE;
  }
  if (effect.stat === 'bombCapacity') {
    filled.bombCapacity = player.bombCapacity ?? BOMB_MAX_PER_PLAYER;
  }
  // `applyEffect` attend un `Character` (PV obligatoires) mais ne lit les PV
  // que pour la stat 'health' : valeurs provisoires, retirées ensuite si le
  // joueur n'en avait pas.
  const character: Character = { ...filled, health: health ?? 1, maxHealth: maxHealth ?? 1 };
  const result: Player = { ...applyEffect(character, effect) };
  if (health === undefined) delete result.health;
  if (maxHealth === undefined) delete result.maxHealth;
  return result;
}

/** Entrée de `GameState.removedItems` pour un item retiré. */
function removal(item: Item, reason: RemovedItem['reason']): RemovedItem {
  return { id: item.id, position: { ...item.position }, reason };
}

/**
 * Fait ramasser au joueur les items de sa case (Bombs/Objects, #158) et les
 * retire de la partie, chaque effet passant par `applyItemEffect`. Les items
 * ramassés s'ajoutent à `removedItems` avec la raison `'picked'`, et au
 * compteur `stats.itemsPicked` du joueur si les statistiques sont suivies.
 */
function collectPlayerItems(state: GameState, playerId: string): GameState {
  const player = state.players.find((p) => p.id === playerId);
  const items = state.items ?? [];
  if (!player || !items.some((item) => samePosition(item.position, player.position))) {
    return state;
  }
  const collected = collectItems(items, player, applyItemEffect);
  const picked = items.filter((item) => !collected.items.includes(item));
  return {
    ...state,
    players: state.players.map((p) => (p.id === playerId ? collected.target : p)),
    items: collected.items,
    removedItems: [
      ...(state.removedItems ?? []),
      ...picked.map((item) => removal(item, 'picked')),
    ],
    ...(state.stats
      ? { stats: creditStat(state.stats, 'itemsPicked', playerId, state.players, picked.length) }
      : {}),
  };
}

/**
 * Déplace un joueur d'une case dans la direction donnée.
 * Retourne l'état inchangé si le joueur n'existe pas, est mort,
 * si la partie est finie ou si la case cible est bloquée. Les collisions
 * sont définies dans rules.ts (un joueur traverse toutes les bombes).
 * Un pas accepté repart d'une liste `removedItems` vide, où s'ajoutent les
 * items ramassés (`'picked'`).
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
  return resolveGameRules(collectPlayerItems({ ...state, players, removedItems: [] }, playerId));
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
 * une bombe). La bombe explose au bout de `BOMB_FUSION_TICKS` ticks et
 * porte les dégâts `BOMB_DEFAULT_DAMAGE` (config Bombs/Objects, #202).
 *
 * Portée et nombre de bombes simultanées viennent des stats du poseur,
 * valeurs absolues modifiées par les boosts ramassés (`range_up`,
 * `bomb_up`) ; absentes, la config Bombs/Objects s'applique
 * (`objects/config.ts`) : `bombRange ?? BOMB_DEFAULT_RANGE` et
 * `bombCapacity ?? BOMB_MAX_PER_PLAYER`. Une bombe déjà posée garde sa
 * portée, même si le joueur gagne un boost ensuite.
 *
 * Une pose acceptée ne retire aucun item : `removedItems` repart vide.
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
    timer: BOMB_FUSION_TICKS,
    damage: BOMB_DEFAULT_DAMAGE,
  };
  return { ...state, bombs: [...state.bombs, bomb], removedItems: [] };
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
 *
 * Les flammes brûlent les items (décision de jeu actée) : tout item déjà
 * posé sur une case de flamme de la chaîne est retiré et ajouté à
 * `removedItems` avec la raison `'burned'`. Un item lâché par une caisse
 * détruite dans cette même détonation n'est jamais brûlé par elle.
 *
 * Caisses spéciales (`GameState.crateContents`, entrée retirée à la
 * destruction) : `'item'` lâche toujours un item (`dropGuaranteedItem`),
 * `'trap'` pose sur sa case une bombe allumée (`TRAP_OWNER_ID`,
 * `TRAP_BOMB_FUSE_TICKS`, `BOMB_DEFAULT_RANGE`) qui n'explose pas dans
 * cette chaîne. Les autres caisses gardent le tirage `maybeDropItem`.
 *
 * Statistiques (si suivies) : chaque caisse détruite est créditée au
 * propriétaire de la première bombe de la chaîne dont la flamme l'a touchée
 * (`stats.cratesDestroyed`, voir `GameStats`).
 */
function detonate(state: GameState, triggeredIds: string[]): GameState {
  const chain = resolveChainReaction(state.map, state.bombs, triggeredIds);
  if (chain.length === 0) {
    return state;
  }

  const explodedIds = new Set(chain.map(({ bomb }) => bomb.id));
  const destructibleHit = chain.flatMap(({ zone }) => zone.destructibleHit);
  // Propriétaire de la bombe à l'origine de chaque entrée de destructibleHit.
  const hitOwners = chain.flatMap(({ bomb, zone }) => zone.destructibleHit.map(() => bomb.ownerId));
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
  const trapBombs: Bomb[] = [];
  let crateContents = state.crateContents;
  let stats = state.stats;
  const seenWalls = new Set<string>();
  for (const [index, position] of destructibleHit.entries()) {
    const key = `${position.x},${position.y}`;
    if (seenWalls.has(key)) {
      continue;
    }
    seenWalls.add(key);
    if (state.map.tiles[position.y]?.[position.x] === TileType.WALL_DESTRUCTIBLE) {
      stats = creditStat(stats, 'cratesDestroyed', hitOwners[index], state.players);
      const content = crateContents?.[key];
      if (content !== undefined) {
        crateContents = { ...crateContents };
        delete crateContents[key];
      }
      if (content === 'trap') {
        trapBombs.push({
          id: crypto.randomUUID(),
          ownerId: TRAP_OWNER_ID,
          position: { x: position.x, y: position.y },
          range: BOMB_DEFAULT_RANGE,
          timer: TRAP_BOMB_FUSE_TICKS,
          damage: BOMB_DEFAULT_DAMAGE,
        });
        continue;
      }
      const item =
        content === 'item'
          ? dropGuaranteedItem(crypto.randomUUID(), position, rng)
          : maybeDropItem(crypto.randomUUID(), position, rng);
      if (item) {
        // Durée de vie au sol : seulement si la config la fixe (sinon
        // l'item reste jusqu'au ramassage ou à la brûlure).
        droppedItems.push(
          ITEM_DESPAWN_TICKS === undefined ? item : { ...item, despawnTimer: ITEM_DESPAWN_TICKS },
        );
      }
    }
  }

  // Les items déjà posés sont brûlés AVANT l'ajout des drops de cette
  // détonation, qui échappent donc à ses flammes.
  const flames = chain.flatMap(({ zone }) => zone.cells);
  const existing = state.items ?? [];
  const isBurned = (item: Item) => flames.some((cell) => samePosition(cell, item.position));
  const burned = existing.filter(isBurned);

  return {
    ...state,
    map: destroyWalls(state.map, destructibleHit),
    bombs: [...state.bombs.filter((bomb) => !explodedIds.has(bomb.id)), ...trapBombs],
    explosions: [...state.explosions, ...explosions],
    items: [...existing.filter((item) => !isBurned(item)), ...droppedItems],
    removedItems: [
      ...(state.removedItems ?? []),
      ...burned.map((item) => removal(item, 'burned')),
    ],
    ...(crateContents !== state.crateContents ? { crateContents } : {}),
    ...(stats !== state.stats ? { stats } : {}),
  };
}

/**
 * Fait exploser une bombe précise (et la réaction en chaîne qu'elle
 * déclenche). `removedItems` repart vide puis reçoit les items brûlés.
 * Retourne l'état inchangé si la bombe n'existe pas.
 */
export function resolveExplosion(state: GameState, bombId: string): GameState {
  if (!state.bombs.some((bomb) => bomb.id === bombId)) {
    return state;
  }
  return detonate({ ...state, removedItems: [] }, [bombId]);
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
 * Fait expirer les boosts temporaires de stat des joueurs (`speed_up`,
 * `shield`, voir `applyItemEffect`) : chaque minuteur de `boostTimers`
 * décrémente d'un tick ; à 0, la stat reprend sa valeur de `boostBase` et
 * la clé est retirée des deux tables (table vide omise). Les joueurs sans
 * boost temporaire sont retournés tels quels.
 */
function tickBoostTimers(players: Player[]): Player[] {
  return players.map((player) => {
    const timers = player.boostTimers;
    if (!timers) {
      return player;
    }

    const next: Player = { ...player };
    const remaining: NonNullable<Player['boostTimers']> = {};
    const base: NonNullable<Player['boostBase']> = { ...player.boostBase };
    for (const stat of ['speed', 'shield'] as const) {
      const ticksLeft = timers[stat];
      if (ticksLeft === undefined) {
        continue;
      }
      if (ticksLeft - 1 > 0) {
        remaining[stat] = ticksLeft - 1;
        continue;
      }
      const restored = base[stat];
      if (stat === 'speed') {
        next.speed = restored ?? player.speed;
      } else {
        next.shield = restored ?? 0;
      }
      delete base[stat];
    }

    next.boostTimers = Object.keys(remaining).length > 0 ? remaining : undefined;
    next.boostBase = Object.keys(base).length > 0 ? base : undefined;
    return next;
  });
}

/**
 * Fait vieillir les items qui ont un `despawnTimer` : décrémenté d'un tick,
 * l'item est retiré à 0 (raison `'expired'`). Sans `despawnTimer`, un item
 * reste jusqu'au ramassage (`ITEM_DESPAWN_TICKS` vaut `undefined` par défaut).
 */
function tickItemDespawn(items: Item[] | undefined): { items: Item[] | undefined; expired: Item[] } {
  if (!items) {
    return { items, expired: [] };
  }
  const kept: Item[] = [];
  const expired: Item[] = [];
  for (const item of items) {
    if (item.despawnTimer === undefined) {
      kept.push(item);
    } else if (item.despawnTimer - 1 > 0) {
      kept.push({ ...item, despawnTimer: item.despawnTimer - 1 });
    } else {
      expired.push(item);
    }
  }
  return { items: kept, expired };
}

/**
 * Avance la partie d'un tick : décompte les timers des bombes, fait
 * exploser en une seule réaction en chaîne toutes celles arrivées à 0,
 * décompte les timers des capacités temporaires des joueurs (voir
 * `tickAbilityTimers`) et de leurs boosts de stat (`tickBoostTimers`),
 * fait vieillir les items (`tickItemDespawn`), et avance le compteur `tick`
 * (dont certaines stratégies de bots ont besoin, #199). `removedItems`
 * repart vide : items expirés, puis items brûlés par la détonation.
 * Les explosions sont transitoires :
 * seules celles du tick courant figurent dans l'état retourné. Le
 * déplacement des ennemis (#199 point 2) est piloté depuis l'extérieur
 * (voir #208, Bots) ; les dégâts (explosion et contact) et la fin de manche
 * sont calculés par `resolveGameRules`. La mort subite (opt-in,
 * `GameState.suddenDeath`) s'applique entre la détonation et les règles
 * (`applySuddenDeath`), puis peut conclure la manche (`concludeSuddenDeath`).
 */
export function tick(state: GameState): GameState {
  if (state.status !== 'playing') {
    return state;
  }

  const bombs = state.bombs.map((bomb) => ({ ...bomb, timer: bomb.timer - 1 }));
  const triggeredIds = bombs.filter((bomb) => bomb.timer <= 0).map((bomb) => bomb.id);
  const players = tickBoostTimers(tickAbilityTimers(state.players));
  const { items, expired } = tickItemDespawn(state.items);

  const next = detonate(
    {
      ...state,
      bombs,
      players,
      items,
      explosions: [],
      removedItems: expired.map((item) => removal(item, 'expired')),
      tick: (state.tick ?? 0) + 1,
    },
    triggeredIds,
  );

  return concludeSuddenDeath(resolveGameRules(applySuddenDeath(next)));
}

/**
 * Fait avancer le temps fin de `dtMs` millisecondes, indépendamment du tick
 * (1 s, trop grossier pour l'invincibilité de 1,5 s) : décrémente
 * `Player.invincibleMs` sans descendre sous 0. Appelée par le GameController
 * toutes les `ADVANCE_TIME_MS`. Ne résout aucune règle (un contact qui
 * persiste ne blesse pas : voir `touchingEnemyIds`). Retourne le même état
 * si rien ne change (aucun joueur invincible, ou `dtMs` non fini / <= 0).
 */
export function advanceTime(state: GameState, dtMs: number): GameState {
  if (!Number.isFinite(dtMs) || dtMs <= 0) {
    return state;
  }
  if (!state.players.some((player) => (player.invincibleMs ?? 0) > 0)) {
    return state;
  }
  const players = state.players.map((player) =>
    (player.invincibleMs ?? 0) > 0
      ? { ...player, invincibleMs: Math.max(0, player.invincibleMs! - dtMs) }
      : player,
  );
  return { ...state, players };
}
