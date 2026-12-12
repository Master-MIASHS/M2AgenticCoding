import { describe, expect, it } from 'vitest';
import type { BotEntity } from '../../../types/BotStrategy';
import type { GameState } from '../../../types/GameState';
import { TileType } from '../../../types/Map';
import type { Player } from '../../../types/Player';
import { createEmptyMap } from '../../generation/grid';
import { createBoostItem } from '../../objects/items';
import { moveEnemy, movePlayer, tick } from '../actions';
import { createInitialState } from '../state';

function player(id: string, x: number, y: number, extra: Partial<Player> = {}): Player {
  return { id, position: { x, y }, direction: 'down', speed: 1, alive: true, ...extra };
}

function enemy(id: string, x: number, y: number, hp = 1): BotEntity {
  return {
    id,
    type: 'tracker',
    difficulty: 'Moyen',
    position: { x, y },
    stats: { speed: 1, hp, damage: 1 },
    abilities: [],
    alive: true,
  };
}

/** Partie 7×7 à trois joueurs (elle continue quand l'un meurt), statistiques actives. */
function createState(enemies: BotEntity[] = []): GameState {
  return createInitialState(
    createEmptyMap(7, 7),
    [player('p1', 6, 6), player('p2', 6, 5), player('p3', 5, 6)],
    enemies,
    { trackStats: true },
  );
}

describe('statistiques de fin de partie', () => {
  it('sont absentes par défaut et initialisées vides avec trackStats', () => {
    const map = createEmptyMap(5, 5);
    expect(createInitialState(map, []).stats).toBeUndefined();
    expect(createState().stats).toEqual({ enemiesKilled: {}, cratesDestroyed: {}, itemsPicked: {} });
  });

  it('ne comptent rien quand elles ne sont pas activées', () => {
    const state: GameState = { ...createState([enemy('e1', 3, 2)]), stats: undefined };
    state.bombs = [{ id: 'b1', ownerId: 'p1', position: { x: 2, y: 2 }, range: 1, timer: 1 }];
    const next = tick(state);
    expect(next.enemies![0].alive).toBe(false);
    expect(next.stats).toBeUndefined();
  });

  it('comptent les items ramassés par joueur', () => {
    const state = createState();
    state.items = [createBoostItem('i1', { x: 6, y: 4 }, 'bomb_up')];
    const next = movePlayer(state, 'p2', 'up');
    expect(next.stats!.itemsPicked).toEqual({ p2: 1 });
  });

  it('comptent les caisses détruites au propriétaire de la bombe', () => {
    const state = createState();
    state.map.tiles[0][2] = TileType.WALL_DESTRUCTIBLE;
    state.map.tiles[2][0] = TileType.WALL_DESTRUCTIBLE;
    state.bombs = [{ id: 'b1', ownerId: 'p1', position: { x: 2, y: 2 }, range: 2, timer: 1 }];
    // (2,0) et (0,2) sont à portée 2 de (2,2).
    state.map.tiles[2][0] = TileType.WALL_DESTRUCTIBLE;
    const next = tick(state);
    expect(next.stats!.cratesDestroyed).toEqual({ p1: 2 });
  });

  it('en chaîne, crédite le propriétaire de la bombe dont la flamme a touché', () => {
    const state = createState([enemy('e1', 3, 0)]);
    state.map.tiles[3][1] = TileType.WALL_DESTRUCTIBLE; // touchée par la bombe de p1
    state.map.tiles[3][3] = TileType.WALL_DESTRUCTIBLE; // touchée seulement par celle de p2
    state.bombs = [
      { id: 'b1', ownerId: 'p1', position: { x: 1, y: 1 }, range: 2, timer: 1 },
      { id: 'b2', ownerId: 'p2', position: { x: 3, y: 1 }, range: 2, timer: 99 },
    ];
    const next = tick(state);
    expect(next.bombs).toEqual([]);
    expect(next.stats!.cratesDestroyed).toEqual({ p1: 1, p2: 1 });
    expect(next.stats!.enemiesKilled).toEqual({ p2: 1 });
  });

  it('une caisse touchée par deux flammes compte une fois, pour la première bombe de la chaîne', () => {
    const state = createState();
    state.map.tiles[3][2] = TileType.WALL_DESTRUCTIBLE;
    state.bombs = [
      { id: 'b1', ownerId: 'p1', position: { x: 2, y: 1 }, range: 2, timer: 1 },
      { id: 'b2', ownerId: 'p2', position: { x: 2, y: 5 }, range: 2, timer: 1 },
    ];
    expect(tick(state).stats!.cratesDestroyed).toEqual({ p1: 1 });
  });

  it('comptent les ennemis tués par explosion, une seule fois', () => {
    const state = createState([enemy('e1', 3, 2), enemy('e2', 2, 3, 2)]);
    state.bombs = [{ id: 'b1', ownerId: 'p1', position: { x: 2, y: 2 }, range: 1, timer: 1 }];
    const next = tick(state);
    expect(next.stats!.enemiesKilled).toEqual({ p1: 1 });
    // Une nouvelle résolution des règles (mouvement) ne recompte pas.
    expect(movePlayer(next, 'p1', 'up').stats!.enemiesKilled).toEqual({ p1: 1 });
  });

  it('ne crédite rien pour une bombe d’ennemi', () => {
    const state = createState([enemy('e1', 3, 2), enemy('e2', 0, 0)]);
    state.bombs = [{ id: 'b1', ownerId: 'e2', position: { x: 2, y: 2 }, range: 1, timer: 1 }];
    const next = tick(state);
    expect(next.enemies![0].alive).toBe(false);
    expect(next.stats!.enemiesKilled).toEqual({});
  });
});

describe('cause de la mort d’un joueur', () => {
  it('explosion de la bombe d’un autre joueur (source = son id)', () => {
    const state = createState();
    state.players[0] = player('p1', 3, 2);
    state.bombs = [{ id: 'b1', ownerId: 'p2', position: { x: 2, y: 2 }, range: 1, timer: 1 }];
    const p1 = tick(state).players[0];
    expect(p1).toMatchObject({ alive: false, deathCause: 'explosion', deathSourceId: 'p2' });
  });

  it('sa propre bombe, avec un modèle de vie (dernier PV)', () => {
    const state = createState();
    state.players[0] = player('p1', 2, 2, { health: 1, maxHealth: 3 });
    state.bombs = [{ id: 'b1', ownerId: 'p1', position: { x: 2, y: 2 }, range: 1, timer: 1 }];
    const p1 = tick(state).players[0];
    expect(p1).toMatchObject({ alive: false, deathCause: 'explosion', deathSourceId: 'p1' });
  });

  it('un joueur blessé mais vivant n’a pas de cause de mort', () => {
    const state = createState();
    state.players[0] = player('p1', 2, 2, { health: 3, maxHealth: 3 });
    state.bombs = [{ id: 'b1', ownerId: 'p2', position: { x: 2, y: 2 }, range: 1, timer: 1 }];
    const p1 = tick(state).players[0];
    expect(p1.alive).toBe(true);
    expect(p1.deathCause).toBeUndefined();
  });

  it('contact avec un ennemi (sans modèle de vie)', () => {
    const state = createState([enemy('e1', 5, 5)]);
    const next = moveEnemy(state, 'e1', 'right');
    expect(next.players.find((p) => p.id === 'p2')).toMatchObject({
      alive: false,
      deathCause: 'enemy',
      deathSourceId: 'e1',
    });
  });

  it('contact avec un ennemi au dernier PV', () => {
    const state = createState([enemy('e1', 5, 5)]);
    state.players[1] = player('p2', 6, 5, { health: 1, maxHealth: 3 });
    const next = moveEnemy(state, 'e1', 'right');
    expect(next.players[1]).toMatchObject({ alive: false, deathCause: 'enemy', deathSourceId: 'e1' });
  });
});
