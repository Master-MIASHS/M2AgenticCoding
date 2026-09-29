import { describe, expect, it } from 'vitest';
import { createEmptyMap } from '../../generation/grid';
import { TileType } from '../../../types/Map';
import type { GameState } from '../../../types/GameState';
import { movePlayer, tick } from '../actions';
import { canMoveTo, isHitByExplosion, resolveGameRules } from '../rules';

function createState(): GameState {
  return {
    map: createEmptyMap(5, 5),
    players: [
      { id: 'p1', position: { x: 1, y: 1 }, direction: 'right', speed: 1, alive: true },
      { id: 'p2', position: { x: 3, y: 3 }, direction: 'left', speed: 1, alive: true },
    ],
    bombs: [],
    explosions: [],
    status: 'playing',
  };
}

describe('collisions', () => {
  it('blocks walls, bombs, living players and map boundaries', () => {
    const state = createState();
    state.map.tiles[1][2] = TileType.WALL;
    state.map.tiles[2][1] = TileType.WALL_DESTRUCTIBLE;
    state.bombs = [{ id: 'b1', ownerId: 'p1', position: { x: 0, y: 1 }, range: 2, timer: 2 }];

    expect(canMoveTo(state, 'p1', { x: 2, y: 1 })).toBe(false);
    expect(canMoveTo(state, 'p1', { x: 1, y: 2 })).toBe(false);
    expect(canMoveTo(state, 'p1', { x: 0, y: 1 })).toBe(false);
    expect(canMoveTo(state, 'p1', { x: 3, y: 3 })).toBe(false);
    expect(canMoveTo(state, 'p1', { x: -1, y: 1 })).toBe(false);
    expect(canMoveTo(state, 'p1', { x: 1, y: 0 })).toBe(true);
  });

  it('lets a player leave a bomb but prevents entering its cell again', () => {
    const state = createState();
    state.bombs = [{ id: 'b1', ownerId: 'p1', position: { x: 1, y: 1 }, range: 2, timer: 2 }];

    const outside = movePlayer(state, 'p1', 'right');
    expect(outside.players[0].position).toEqual({ x: 2, y: 1 });
    expect(movePlayer(outside, 'p1', 'left')).toBe(outside);
  });

  it('stops explosion damage at walls and outside the cross', () => {
    const map = createEmptyMap(5, 5);
    map.tiles[2][2] = TileType.WALL;
    map.tiles[1][1] = TileType.WALL_DESTRUCTIBLE;
    const explosion = { id: 'e1', position: { x: 1, y: 2 }, range: 3 };

    expect(isHitByExplosion(map, explosion, { x: 1, y: 2 })).toBe(true);
    expect(isHitByExplosion(map, explosion, { x: 0, y: 2 })).toBe(true);
    expect(isHitByExplosion(map, explosion, { x: 3, y: 2 })).toBe(false);
    expect(isHitByExplosion(map, explosion, { x: 1, y: 0 })).toBe(false);
    expect(isHitByExplosion(map, explosion, { x: 2, y: 3 })).toBe(false);
  });
});

describe('victory and defeat', () => {
  it('marks the last survivor as the winner after a bomb explodes', () => {
    const state = createState();
    state.bombs = [{ id: 'b1', ownerId: 'p2', position: { x: 1, y: 2 }, range: 1, timer: 0 }];

    const next = tick(state);
    expect(next.players.map((player) => player.alive)).toEqual([false, true]);
    expect(next.status).toBe('won');
    expect(state.players[0].alive).toBe(true);
    expect(state.status).toBe('playing');
  });

  it('marks a round lost when nobody survives, including a solo game', () => {
    const state = createState();
    state.explosions = [
      { id: 'e1', position: { x: 1, y: 1 }, range: 1 },
      { id: 'e2', position: { x: 3, y: 3 }, range: 1 },
    ];
    const next = resolveGameRules(state);
    expect(next.players.every((player) => !player.alive)).toBe(true);
    expect(next.status).toBe('lost');

    const solo = createState();
    solo.players = [solo.players[0]];
    expect(resolveGameRules({ ...solo, explosions: state.explosions }).status).toBe('lost');
  });

  it('keeps a solo game running while its player is alive', () => {
    const state = createState();
    state.players = [state.players[0]];
    expect(resolveGameRules(state)).toBe(state);
  });
});
