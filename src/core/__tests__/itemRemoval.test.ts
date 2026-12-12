import { describe, expect, it } from 'vitest';
import type { GameState } from '../../../types/GameState';
import type { Item } from '../../../types/Item';
import { TileType } from '../../../types/Map';
import { createEmptyMap } from '../../generation/grid';
import { createBoostItem, createHeartItem } from '../../objects/items';
import { moveEnemy, movePlayer, placeBomb, resolveExplosion, tick } from '../actions';

function createState(): GameState {
  return {
    map: createEmptyMap(7, 7),
    players: [{ id: 'p1', position: { x: 0, y: 6 }, direction: 'down', speed: 1, alive: true }],
    bombs: [],
    explosions: [],
    items: [],
    enemies: [
      {
        id: 'e1',
        type: 'tracker',
        difficulty: 'Moyen',
        position: { x: 6, y: 0 },
        stats: { speed: 1, hp: 1, damage: 1 },
        abilities: [],
        alive: true,
      },
    ],
    status: 'playing',
  };
}

const ids = (items: Item[] | undefined) => (items ?? []).map((item) => item.id);

describe('explosion : les flammes brûlent les items posés', () => {
  it('retire un item sur une case de flamme et le signale burned', () => {
    const state = createState();
    const burned = createBoostItem('burned', { x: 3, y: 2 }, 'bomb_up');
    const safe = createBoostItem('safe', { x: 5, y: 5 }, 'range_up');
    state.items = [burned, safe];
    state.bombs = [{ id: 'b1', ownerId: 'p1', position: { x: 2, y: 2 }, range: 1, timer: 1 }];

    const next = tick(state);

    expect(ids(next.items)).toEqual(['safe']);
    expect(next.removedItems).toEqual([{ id: 'burned', position: { x: 3, y: 2 }, reason: 'burned' }]);
  });

  it('brûle aussi l’item posé sur la case de la bombe', () => {
    const state = createState();
    state.items = [createHeartItem('h', { x: 2, y: 2 }, 1)];
    state.bombs = [{ id: 'b1', ownerId: 'p1', position: { x: 2, y: 2 }, range: 1, timer: 1 }];

    expect(tick(state).items).toEqual([]);
  });

  it('ne brûle pas un item derrière un mur', () => {
    const state = createState();
    state.map.tiles[2][3] = TileType.WALL;
    state.items = [createBoostItem('behind', { x: 4, y: 2 }, 'bomb_up')];
    state.bombs = [{ id: 'b1', ownerId: 'p1', position: { x: 2, y: 2 }, range: 3, timer: 1 }];

    const next = tick(state);

    expect(ids(next.items)).toEqual(['behind']);
    expect(next.removedItems).toEqual([]);
  });

  it('brûle les items de toute la réaction en chaîne', () => {
    const state = createState();
    state.items = [
      createBoostItem('near-a', { x: 1, y: 0 }, 'bomb_up'),
      // Hors de portée de b1, mais dans celle de b2 qu'elle déclenche.
      createBoostItem('near-b', { x: 4, y: 3 }, 'range_up'),
    ];
    state.bombs = [
      { id: 'b1', ownerId: 'p1', position: { x: 1, y: 1 }, range: 2, timer: 1 },
      { id: 'b2', ownerId: 'p1', position: { x: 3, y: 1 }, range: 2, timer: 9 },
      { id: 'b3', ownerId: 'p1', position: { x: 3, y: 3 }, range: 1, timer: 9 },
    ];

    const next = tick(state);

    expect(next.bombs).toEqual([]);
    expect(next.items).toEqual([]);
    expect(next.removedItems?.map((removed) => [removed.id, removed.reason])).toEqual([
      ['near-a', 'burned'],
      ['near-b', 'burned'],
    ]);
  });

  it('ne brûle pas l’item lâché par une caisse détruite dans la même détonation', () => {
    // Le tirage d'un drop dépend du tick (PRNG seedé) : on cherche un tick où
    // la caisse lâche un item, de façon déterministe.
    let dropped: GameState | undefined;
    for (let seed = 0; seed < 50 && !dropped; seed += 1) {
      const state = createState();
      state.tick = seed;
      state.map.tiles[2][3] = TileType.WALL_DESTRUCTIBLE;
      state.items = [createBoostItem('old', { x: 1, y: 2 }, 'bomb_up')];
      state.bombs = [{ id: 'b1', ownerId: 'p1', position: { x: 2, y: 2 }, range: 2, timer: 1 }];
      const next = tick(state);
      if ((next.items ?? []).length > 0) {
        dropped = next;
      }
    }

    expect(dropped).toBeDefined();
    expect(dropped!.items).toHaveLength(1);
    expect(dropped!.items![0].position).toEqual({ x: 3, y: 2 });
    expect(dropped!.removedItems).toEqual([{ id: 'old', position: { x: 1, y: 2 }, reason: 'burned' }]);
  });

  it('resolveExplosion brûle aussi les items et repart d’une liste vide', () => {
    const state = createState();
    state.removedItems = [{ id: 'stale', position: { x: 0, y: 0 }, reason: 'picked' }];
    state.items = [createBoostItem('i', { x: 2, y: 3 }, 'bomb_up')];
    state.bombs = [{ id: 'b1', ownerId: 'p1', position: { x: 2, y: 2 }, range: 1, timer: 5 }];

    const next = resolveExplosion(state, 'b1');

    expect(next.items).toEqual([]);
    expect(next.removedItems).toEqual([{ id: 'i', position: { x: 2, y: 3 }, reason: 'burned' }]);
  });
});

describe('removedItems : raison de disparition, dernière étape seulement', () => {
  it('picked : ramassage dans movePlayer', () => {
    const state = createState();
    state.items = [createBoostItem('i', { x: 1, y: 6 }, 'bomb_up')];

    const next = movePlayer(state, 'p1', 'right');

    expect(next.removedItems).toEqual([{ id: 'i', position: { x: 1, y: 6 }, reason: 'picked' }]);
  });

  it('expired : despawnTimer décrémenté à chaque tick, item retiré à 0', () => {
    const state = createState();
    state.items = [
      { ...createBoostItem('short', { x: 4, y: 4 }, 'bomb_up'), despawnTimer: 2 },
      createBoostItem('forever', { x: 5, y: 4 }, 'bomb_up'),
    ];

    const first = tick(state);
    expect(first.items?.find((item) => item.id === 'short')?.despawnTimer).toBe(1);
    expect(first.items?.find((item) => item.id === 'forever')?.despawnTimer).toBeUndefined();
    expect(first.removedItems).toEqual([]);

    const second = tick(first);
    expect(ids(second.items)).toEqual(['forever']);
    expect(second.removedItems).toEqual([{ id: 'short', position: { x: 4, y: 4 }, reason: 'expired' }]);
    // L'état d'origine n'est pas modifié.
    expect(state.items[0].despawnTimer).toBe(2);
  });

  it('est remis à zéro par le tick suivant et par une action qui ne retire rien', () => {
    const state = createState();
    state.items = [createBoostItem('i', { x: 1, y: 6 }, 'bomb_up')];

    const picked = movePlayer(state, 'p1', 'right');
    expect(picked.removedItems).toHaveLength(1);

    expect(tick(picked).removedItems).toEqual([]);
    expect(movePlayer(picked, 'p1', 'right').removedItems).toEqual([]);
    expect(placeBomb(picked, 'p1').removedItems).toEqual([]);
  });

  it('survit au mouvement des ennemis qui suit le tick (stepEnemies(tick(state)))', () => {
    const state = createState();
    state.items = [createBoostItem('i', { x: 3, y: 2 }, 'bomb_up')];
    state.bombs = [{ id: 'b1', ownerId: 'p1', position: { x: 2, y: 2 }, range: 1, timer: 1 }];

    const ticked = tick(state);
    const afterEnemy = moveEnemy(ticked, 'e1', 'left');

    expect(afterEnemy.enemies?.[0].position).toEqual({ x: 5, y: 0 });
    expect(afterEnemy.removedItems).toEqual([{ id: 'i', position: { x: 3, y: 2 }, reason: 'burned' }]);
  });
});
