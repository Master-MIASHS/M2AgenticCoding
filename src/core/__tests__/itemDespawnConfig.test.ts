import { describe, expect, it, vi } from 'vitest';
import type { GameState } from '../../../types/GameState';
import { TileType } from '../../../types/Map';
import { createEmptyMap } from '../../generation/grid';
import { tick } from '../actions';

// La vraie config laisse ITEM_DESPAWN_TICKS à undefined (pas d'expiration) :
// on la fixe ici pour prouver que le Core la lit au moment du drop.
vi.mock('../../objects/config', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../objects/config')>()),
  ITEM_DESPAWN_TICKS: 4,
}));

describe('ITEM_DESPAWN_TICKS fixé dans la config', () => {
  it('un item lâché par une caisse reçoit ce despawnTimer', () => {
    let dropped: GameState | undefined;
    for (let seed = 0; seed < 50 && !dropped; seed += 1) {
      const state: GameState = {
        map: createEmptyMap(5, 5),
        players: [],
        bombs: [{ id: 'b1', ownerId: 'p1', position: { x: 1, y: 1 }, range: 1, timer: 1 }],
        explosions: [],
        items: [],
        tick: seed,
        status: 'playing',
      };
      state.map.tiles[1][2] = TileType.WALL_DESTRUCTIBLE;
      const next = tick(state);
      if ((next.items ?? []).length > 0) {
        dropped = next;
      }
    }

    expect(dropped?.items?.[0].despawnTimer).toBe(4);
  });
});
