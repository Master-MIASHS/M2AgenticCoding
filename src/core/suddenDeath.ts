import type { GameState } from '../../types/GameState';
import type { GameMap } from '../../types/Map';
import { TileType } from '../../types/Map';
import type { Position } from '../../types/Position';
import { samePosition } from '../shared/position';

/**
 * Mort subite (règle complète : `SuddenDeathConfig` dans `types/GameState.ts`).
 * Fonctions pures, appelées par `tick()` : `applySuddenDeath` après la
 * détonation, `concludeSuddenDeath` après `resolveGameRules`.
 */

/**
 * Ordre de fermeture des cases : anneau par anneau, de l'extérieur vers le
 * centre (anneau r = cases à distance r du bord) ; dans un anneau, sens
 * horaire depuis son coin haut-gauche. Les cases `WALL` sont omises : la
 * dernière case de la liste est la plus centrale encore ouverte.
 */
export function suddenDeathOrder(map: GameMap): Position[] {
  const order: Position[] = [];
  const push = (x: number, y: number) => {
    if (map.tiles[y]?.[x] !== TileType.WALL) {
      order.push({ x, y });
    }
  };

  for (let ring = 0; ; ring += 1) {
    const left = ring;
    const top = ring;
    const right = map.width - 1 - ring;
    const bottom = map.height - 1 - ring;
    if (left > right || top > bottom) {
      break;
    }
    if (top === bottom) {
      for (let x = left; x <= right; x += 1) push(x, top);
      continue;
    }
    if (left === right) {
      for (let y = top; y <= bottom; y += 1) push(left, y);
      continue;
    }
    for (let x = left; x <= right; x += 1) push(x, top);
    for (let y = top + 1; y <= bottom; y += 1) push(right, y);
    for (let x = right - 1; x >= left; x -= 1) push(x, bottom);
    for (let y = bottom - 1; y > top; y -= 1) push(left, y);
  }
  return order;
}

/** Vrai quand toute la spirale est fermée : il ne reste qu'une case (ou aucune) hors `WALL`. */
export function isSuddenDeathOver(state: GameState): boolean {
  const config = state.suddenDeath;
  if (!config || (state.tick ?? 0) < config.startTick) {
    return false;
  }
  return (state.dangerWarnings ?? []).length === 0 && suddenDeathOrder(state.map).length <= 1;
}

/**
 * Le mur tombe sur `cell` : la case devient `WALL`, joueurs et ennemis
 * dessus meurent, bombes retirées sans exploser, items retirés (signalés
 * `'expired'`), contenu de caisse oublié.
 */
function dropWall(state: GameState, cell: Position): GameState {
  const on = (position: Position) => samePosition(position, cell);
  const tiles = state.map.tiles.map((row) => [...row]);
  tiles[cell.y][cell.x] = TileType.WALL;

  const players = state.players.map((player) => {
    if (!player.alive || !on(player.position)) {
      return player;
    }
    const dead = { ...player, alive: false, deathCause: 'sudden-death' as const };
    delete dead.deathSourceId;
    if (dead.health !== undefined) dead.health = 0;
    return dead;
  });
  const enemies = state.enemies?.map((enemy) =>
    enemy.alive && on(enemy.position)
      ? { ...enemy, alive: false, stats: { ...enemy.stats, hp: 0 } }
      : enemy,
  );
  const crushedItems = (state.items ?? []).filter((item) => on(item.position));

  const next: GameState = {
    ...state,
    map: { ...state.map, tiles },
    players,
    enemies,
    bombs: state.bombs.filter((bomb) => !on(bomb.position)),
  };
  if (state.items) {
    next.items = state.items.filter((item) => !on(item.position));
  }
  if (crushedItems.length > 0) {
    next.removedItems = [
      ...(state.removedItems ?? []),
      ...crushedItems.map((item) => ({
        id: item.id,
        position: { ...item.position },
        reason: 'expired' as const,
      })),
    ];
  }
  const key = `${cell.x},${cell.y}`;
  if (state.crateContents && key in state.crateContents) {
    const crateContents = { ...state.crateContents };
    delete crateContents[key];
    next.crateContents = crateContents;
  }
  return next;
}

/**
 * Étape de mort subite du tick courant (`state.tick` déjà avancé) :
 * 1. tous les `stepTicks` depuis `startTick`, annonce la prochaine case de
 *    `suddenDeathOrder` pas encore annoncée — sauf s'il n'en reste qu'une
 *    (la dernière case n'est jamais fermée) ;
 * 2. la case annoncée il y a `warningTicks` ticks (tête de
 *    `dangerWarnings`, une annonce par pas) devient `WALL` (`dropWall`) ;
 * 3. spirale terminée : les ennemis encore vivants meurent écrasés.
 * Sans `suddenDeath` ou avant `startTick` : état inchangé.
 */
export function applySuddenDeath(state: GameState): GameState {
  const config = state.suddenDeath;
  const now = state.tick ?? 0;
  if (!config || now < config.startTick) {
    return state;
  }
  const step = Math.max(1, config.stepTicks);
  let warnings = state.dangerWarnings ?? [];

  if ((now - config.startTick) % step === 0) {
    const pending = suddenDeathOrder(state.map).filter(
      (cell) => !warnings.some((warned) => samePosition(warned, cell)),
    );
    if (pending.length > 1) {
      warnings = [...warnings, pending[0]];
    }
  }

  let next: GameState = state;
  const announcedAt = now - Math.max(0, config.warningTicks);
  if (announcedAt >= config.startTick && (announcedAt - config.startTick) % step === 0 && warnings.length > 0) {
    next = dropWall(next, warnings[0]);
    warnings = warnings.slice(1);
  }
  next = { ...next, dangerWarnings: warnings };

  if (isSuddenDeathOver(next) && next.enemies?.some((enemy) => enemy.alive)) {
    next = {
      ...next,
      enemies: next.enemies.map((enemy) =>
        enemy.alive ? { ...enemy, alive: false, stats: { ...enemy.stats, hp: 0 } } : enemy,
      ),
    };
  }
  return next;
}

/**
 * Fin de manche par la mort subite, après `resolveGameRules` : une fois la
 * spirale fermée, un seul joueur vivant gagne même en solo sans ennemi
 * (sinon la partie ne finirait jamais). Aucun survivant = déjà `'lost'`.
 */
export function concludeSuddenDeath(state: GameState): GameState {
  if (state.status !== 'playing' || !isSuddenDeathOver(state)) {
    return state;
  }
  const survivors = state.players.filter((player) => player.alive).length;
  return survivors === 1 ? { ...state, status: 'won' } : state;
}
