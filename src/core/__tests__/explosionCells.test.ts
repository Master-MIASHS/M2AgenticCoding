import { describe, expect, it } from 'vitest';
import type { Explosion } from '../../../types/Explosion';
import type { GameState } from '../../../types/GameState';
import { TileType } from '../../../types/Map';
import { createEmptyMap } from '../../generation/grid';
import { tick } from '../actions';
import { isHitByExplosion } from '../rules';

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

  it('keeps the wall-aware cross for explosions without cells', () => {
    const map = createEmptyMap(5, 5);
    map.tiles[1][2] = TileType.WALL;
    map.tiles[2][1] = TileType.WALL_DESTRUCTIBLE;
    const explosion: Explosion = { id: 'e1', position: { x: 1, y: 1 }, range: 2 };

    expect(isHitByExplosion(map, explosion, { x: 1, y: 1 })).toBe(true);
    expect(isHitByExplosion(map, explosion, { x: 0, y: 1 })).toBe(true);
    expect(isHitByExplosion(map, explosion, { x: 3, y: 1 })).toBe(false);
    expect(isHitByExplosion(map, explosion, { x: 1, y: 3 })).toBe(false);
    expect(isHitByExplosion(map, explosion, { x: 2, y: 2 })).toBe(false);
    expect(isHitByExplosion(map, explosion, { x: 4, y: 1 })).toBe(false);
  });

  it('eliminates only players in the computed blast cells, through a real bomb', () => {
    // Les dégâts d'explosion aux joueurs passent par tick()/detonate()
    // (#183 point 1), pas par resolveGameRules directement : on vérifie
    // donc le pipeline réel (computeBlastZone -> applyDamage) plutôt
    // qu'une Explosion.cells fournie à la main.
    const state: GameState = {
      map: createEmptyMap(5, 5),
      players: [
        { id: 'hit', position: { x: 2, y: 1 }, direction: 'up', speed: 1, alive: true },
        { id: 'safe', position: { x: 4, y: 4 }, direction: 'up', speed: 1, alive: true },
      ],
      bombs: [{ id: 'b1', ownerId: 'hit', position: { x: 1, y: 1 }, range: 1, timer: 0 }],
      explosions: [],
      status: 'playing',
    };
    const before = structuredClone(state);

    const next = tick(state);

    expect(next.players.map((player) => player.alive)).toEqual([false, true]);
    expect(next.status).toBe('won');
    expect(state).toEqual(before);
  });
});
