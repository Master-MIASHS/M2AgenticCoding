import { describe, expect, it } from 'vitest';
import type { GameState } from '../../../types/GameState';
import { TileType } from '../../../types/Map';
import { createEmptyMap } from '../../generation/grid';
import { BOMB_DEFAULT_RANGE, TRAP_BOMB_FUSE_TICKS, TRAP_OWNER_ID } from '../../objects/config';
import { tick } from '../actions';
import { createInitialState } from '../state';

/** p1 en bas à gauche, bombe de p1 en (2,3) qui touche la caisse (2,1). */
function createState(): GameState {
  const state: GameState = {
    map: createEmptyMap(7, 7),
    players: [
      { id: 'p1', position: { x: 0, y: 6 }, direction: 'down', speed: 1, alive: true },
      { id: 'p2', position: { x: 6, y: 6 }, direction: 'down', speed: 1, alive: true },
    ],
    bombs: [{ id: 'b1', ownerId: 'p1', position: { x: 2, y: 3 }, range: 2, timer: 1 }],
    explosions: [],
    items: [],
    status: 'playing',
  };
  state.map.tiles[1][2] = TileType.WALL_DESTRUCTIBLE;
  return state;
}

describe('caisses spéciales', () => {
  it('createInitialState n’a aucun contenu par défaut, et accepte une table', () => {
    const map = createEmptyMap(5, 5);
    expect(createInitialState(map, []).crateContents).toBeUndefined();
    expect(createInitialState(map, [], [], { crateContents: { '1,1': 'item' } }).crateContents).toEqual({
      '1,1': 'item',
    });
  });

  it('une caisse « item » lâche toujours un objet, quel que soit le tick (tirage ignoré)', () => {
    for (let t = 0; t < 30; t += 1) {
      const state = { ...createState(), tick: t, crateContents: { '2,1': 'item' as const } };
      const next = tick(state);
      expect(next.map.tiles[1][2]).toBe(TileType.FLOOR);
      expect(next.items).toHaveLength(1);
      expect(next.items![0].position).toEqual({ x: 2, y: 1 });
      expect(next.crateContents).toEqual({});
    }
  });

  it('une caisse « trap » fait apparaître une bombe allumée sur sa case, sans objet', () => {
    const state = { ...createState(), crateContents: { '2,1': 'trap' as const } };
    const next = tick(state);
    expect(next.items).toEqual([]);
    expect(next.bombs).toHaveLength(1);
    expect(next.bombs[0]).toMatchObject({
      ownerId: TRAP_OWNER_ID,
      position: { x: 2, y: 1 },
      range: BOMB_DEFAULT_RANGE,
      timer: TRAP_BOMB_FUSE_TICKS,
    });
    expect(next.crateContents).toEqual({});
  });

  it('la bombe piégée explose après TRAP_BOMB_FUSE_TICKS ticks et tue avec la cause « trap »', () => {
    const state = createState();
    state.players[1].position = { x: 4, y: 1 };
    state.crateContents = { '2,1': 'trap' };
    let next = tick(state);
    for (let i = 0; i < TRAP_BOMB_FUSE_TICKS - 1; i += 1) next = tick(next);
    expect(next.players[1].alive).toBe(true);
    next = tick(next);
    expect(next.explosions.some((e) => e.ownerId === TRAP_OWNER_ID)).toBe(true);
    expect(next.players[1]).toMatchObject({ alive: false, deathCause: 'trap', deathSourceId: TRAP_OWNER_ID });
  });

  it('une caisse sans entrée garde le tirage normal (aucun piège)', () => {
    const state = { ...createState(), crateContents: { '5,5': 'trap' as const } };
    const next = tick(state);
    expect(next.bombs).toEqual([]);
    expect(next.crateContents).toEqual({ '5,5': 'trap' });
  });
});
