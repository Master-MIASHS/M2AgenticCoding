import { describe, expect, it } from 'vitest';
import type { Bomb } from '../../../types/Bomb';
import type { GameState } from '../../../types/GameState';
import type { Item } from '../../../types/Item';
import { TileType } from '../../../types/Map';
import { tick } from '../../core/actions';
import { createEmptyMap } from '../../generation/grid';
import { describeCells, listObjects, VIEW_COLORS } from '../objectsView';

function emptyState(): GameState {
  return {
    map: createEmptyMap(5, 5),
    players: [],
    bombs: [],
    explosions: [],
    items: [],
    status: 'playing',
  };
}

const bomb = (id: string, x: number, y: number, timer = 3): Bomb => ({
  id,
  ownerId: 'p',
  position: { x, y },
  range: 2,
  timer,
});

describe('describeCells', () => {
  it('donne une cellule par case de la carte, avec son décor', () => {
    const state = emptyState();
    state.map.tiles[0][0] = TileType.WALL;
    state.map.tiles[1][1] = TileType.WALL_DESTRUCTIBLE;
    state.map.tiles[2][2] = TileType.SPAWN;

    const grid = describeCells(state);

    expect(grid).toHaveLength(5);
    expect(grid[0]).toHaveLength(5);
    expect(grid[0][0].ground).toBe('wall');
    expect(grid[1][1].ground).toBe('wallDestructible');
    expect(grid[2][2].ground).toBe('spawn');
    expect(grid[3][3].ground).toBe('floor');
  });

  it('place les bombes et les items sur leur case', () => {
    const state = emptyState();
    const item: Item = {
      id: 'i1',
      position: { x: 3, y: 1 },
      itemType: 'heart',
      effect: { stat: 'health', value: 1 },
    };
    state.bombs = [bomb('b1', 2, 2)];
    state.items = [item];

    const grid = describeCells(state);

    expect(grid[2][2].bomb?.id).toBe('b1');
    expect(grid[1][3].item?.id).toBe('i1');
    expect(grid[0][0].bomb).toBeUndefined();
  });

  it('marque exactement les cases listées par `cells`', () => {
    const state = emptyState();
    state.explosions = [
      { id: 'e1', position: { x: 1, y: 1 }, range: 2, cells: [{ x: 1, y: 1 }, { x: 2, y: 1 }] },
    ];

    const grid = describeCells(state);

    expect(grid[1][1].exploding).toBe(true);
    expect(grid[1][2].exploding).toBe(true);
    expect(grid[1][3].exploding).toBe(false);
  });

  it('sans `cells`, suit la règle du Core : une croix arrêtée par les murs', () => {
    const state = emptyState();
    state.map.tiles[2][3] = TileType.WALL;
    state.explosions = [{ id: 'e2', position: { x: 1, y: 2 }, range: 3 }];

    const grid = describeCells(state);

    expect(grid[2][1].exploding).toBe(true);
    expect(grid[2][2].exploding).toBe(true);
    expect(grid[2][3].exploding).toBe(false);
    expect(grid[2][4].exploding).toBe(false);
    expect(grid[0][1].exploding).toBe(true);
    expect(grid[3][2].exploding).toBe(false);
    expect(listObjects(state)[0]).toContain('7 case(s)');
  });

  it('ne modifie pas l’état', () => {
    const state = emptyState();
    state.bombs = [bomb('b1', 2, 2)];
    const before = JSON.parse(JSON.stringify(state));

    describeCells(state);

    expect(state).toEqual(before);
  });

  it('montre le résultat réel du Core : mur détruit et cases en explosion après tick', () => {
    const state = emptyState();
    state.map.tiles[2][4] = TileType.WALL_DESTRUCTIBLE;
    state.bombs = [bomb('b1', 2, 2, 1)];

    const after = tick(state);
    const grid = describeCells(after);

    expect(grid[2][4].ground).toBe('floor');
    expect(grid[2][2].exploding).toBe(true);
    expect(grid[2][3].exploding).toBe(true);
    expect(grid[2][2].bomb).toBeUndefined();
  });
});

describe('listObjects', () => {
  it('liste bombes, explosions et items', () => {
    const state = emptyState();
    state.bombs = [bomb('abcdefghij', 1, 2)];
    state.explosions = [{ id: 'e1', position: { x: 3, y: 3 }, range: 2, cells: [{ x: 3, y: 3 }] }];
    state.items = [
      { id: 'i1', position: { x: 0, y: 0 }, itemType: 'boost', effect: { stat: 'speed', value: 1 } },
    ];

    const lines = listObjects(state);

    expect(lines).toHaveLength(3);
    expect(lines[0]).toContain('Bombe abcdefgh');
    expect(lines[1]).toContain('1 case(s)');
    expect(lines[2]).toContain('speed');
  });

  it('renvoie une liste vide quand il n’y a rien', () => {
    expect(listObjects(emptyState())).toEqual([]);
  });
});

describe('VIEW_COLORS', () => {
  it('colorie les murs indestructibles en bleu', () => {
    expect(VIEW_COLORS.wall).toBe('#2563eb');
  });
});
