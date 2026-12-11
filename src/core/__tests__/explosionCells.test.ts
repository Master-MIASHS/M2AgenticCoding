import { describe, expect, it } from 'vitest';
import type { Explosion } from '../../../types/Explosion';
import type { GameState } from '../../../types/GameState';
import { TileType } from '../../../types/Map';
import { createEmptyMap } from '../../generation/grid';
import { isHitByExplosion, resolveGameRules } from '../rules';

describe('explosion cells', () => {
  it('uses the supplied cells even outside the legacy cross and range', () => {
    const map = createEmptyMap(5, 5);
    const explosion: Explosion = {
      id: 'e1', position: { x: 1, y: 1 }, range: 1, cells: [{ x: 3, y: 3 }],
    };

    expect(isHitByExplosion(map, explosion, { x: 3, y: 3 })).toBe(true);
    expect(isHitByExplosion(map, explosion, { x: 1, y: 1 })).toBe(false);
    expect(isHitByExplosion(map, explosion, { x: 2, y: 1 })).toBe(false);
  });

  it('does not fall back to the cross when cells is empty', () => {
    const map = createEmptyMap(5, 5);
    const explosion: Explosion = {
      id: 'e1', position: { x: 1, y: 1 }, range: 3, cells: [],
    };

    expect(isHitByExplosion(map, explosion, { x: 1, y: 1 })).toBe(false);
    expect(isHitByExplosion(map, explosion, { x: 2, y: 1 })).toBe(false);
  });

  it('rejects positions outside every map boundary even if listed', () => {
    const map = createEmptyMap(5, 5);
    const cells = [{ x: -1, y: 1 }, { x: 1, y: -1 }, { x: 5, y: 1 }, { x: 1, y: 5 }];
    const explosion: Explosion = {
      id: 'e1', position: { x: 1, y: 1 }, range: 3, cells,
    };

    for (const cell of cells) {
      expect(isHitByExplosion(map, explosion, cell)).toBe(false);
    }
  });

  it('keeps the recorded zone when a destructible wall is removed', () => {
    const map = createEmptyMap(5, 5);
    map.tiles[1][2] = TileType.WALL_DESTRUCTIBLE;
    const explosion: Explosion = {
      id: 'e1', position: { x: 1, y: 1 }, range: 3,
      cells: [{ x: 1, y: 1 }, { x: 2, y: 1 }],
    };

    expect(isHitByExplosion(map, explosion, { x: 2, y: 1 })).toBe(true);
    expect(isHitByExplosion(map, explosion, { x: 3, y: 1 })).toBe(false);

    map.tiles[1][2] = TileType.FLOOR;

    expect(isHitByExplosion(map, explosion, { x: 2, y: 1 })).toBe(true);
    expect(isHitByExplosion(map, explosion, { x: 3, y: 1 })).toBe(false);
  });

  it('uses the shared blast zone for explosions without cells', () => {
    const map = createEmptyMap(5, 5);
    map.tiles[1][2] = TileType.WALL;
    map.tiles[2][1] = TileType.WALL_DESTRUCTIBLE;
    const explosion: Explosion = { id: 'e1', position: { x: 1, y: 1 }, range: 2 };

    expect(isHitByExplosion(map, explosion, { x: 1, y: 1 })).toBe(true);
    expect(isHitByExplosion(map, explosion, { x: 0, y: 1 })).toBe(true);
    expect(isHitByExplosion(map, explosion, { x: 2, y: 1 })).toBe(false);
    expect(isHitByExplosion(map, explosion, { x: 1, y: 2 })).toBe(false);
    expect(isHitByExplosion(map, explosion, { x: 3, y: 1 })).toBe(false);
    expect(isHitByExplosion(map, explosion, { x: 1, y: 3 })).toBe(false);
    expect(isHitByExplosion(map, explosion, { x: 2, y: 2 })).toBe(false);
    expect(isHitByExplosion(map, explosion, { x: 4, y: 1 })).toBe(false);
  });

  it('eliminates only players in the supplied cells without mutating the state', () => {
    const state: GameState = {
      map: createEmptyMap(5, 5),
      players: [
        { id: 'hit', position: { x: 3, y: 3 }, direction: 'up', speed: 1, alive: true },
        { id: 'safe', position: { x: 2, y: 1 }, direction: 'up', speed: 1, alive: true },
      ],
      bombs: [],
      explosions: [{
        id: 'e1', position: { x: 1, y: 1 }, range: 3, cells: [{ x: 3, y: 3 }],
      }],
      status: 'playing',
    };
    const before = structuredClone(state);

    const next = resolveGameRules(state);

    expect(next.players.map((player) => player.alive)).toEqual([false, true]);
    expect(next.status).toBe('won');
    expect(state).toEqual(before);
  });
});
