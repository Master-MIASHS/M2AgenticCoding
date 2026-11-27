import { describe, expect, it } from 'vitest';
import { createEmptyMap } from '../../generation/grid';
import { TileType } from '../../../types/Map';
import type { GameState } from '../../../types/GameState';
import { movePlayer, placeBomb, resolveExplosion, tick } from '../actions';

function createState(): GameState {
  return {
    map: createEmptyMap(3, 3),
    players: [
      {
        id: 'player-1',
        position: { x: 1, y: 1 },
        direction: 'down',
        speed: 1,
        alive: true,
      },
    ],
    bombs: [],
    explosions: [],
    status: 'playing',
  };
}

describe('movePlayer', () => {
  it('moves an alive player and updates its direction immutably', () => {
    const state = createState();

    const nextState = movePlayer(state, 'player-1', 'right');

    expect(nextState.players[0]).toMatchObject({
      position: { x: 2, y: 1 },
      direction: 'right',
    });
    expect(state.players[0].position).toEqual({ x: 1, y: 1 });
    expect(nextState).not.toBe(state);
  });

  it('does not move through walls or outside the map', () => {
    const state = createState();
    state.map.tiles[1][2] = TileType.WALL;
    const edgeState = createState();
    edgeState.players[0].position = { x: 0, y: 0 };

    const blockedByWall = movePlayer(state, 'player-1', 'right');
    const blockedByBounds = movePlayer(edgeState, 'player-1', 'up');

    expect(blockedByWall).toBe(state);
    expect(blockedByBounds).toBe(edgeState);
  });

  it('ignores unknown or dead players', () => {
    const state = createState();
    state.players[0].alive = false;

    expect(movePlayer(state, 'player-1', 'right')).toBe(state);
    expect(movePlayer(state, 'missing-player', 'right')).toBe(state);
  });
});

describe('resolveExplosion', () => {
  it('destroys soft walls in the blast and stops at hard walls', () => {
    const state: GameState = {
      map: createEmptyMap(5, 5),
      players: [],
      bombs: [{ id: 'b1', ownerId: 'player-1', position: { x: 2, y: 2 }, range: 2, timer: 0 }],
      explosions: [],
      status: 'playing',
    };
    state.map.tiles[2][3] = TileType.WALL_DESTRUCTIBLE; // (x: 3, y: 2), juste à droite de la bombe
    state.map.tiles[2][4] = TileType.FLOOR; // (x: 4, y: 2), derrière le mur mou
    state.map.tiles[2][1] = TileType.WALL; // (x: 1, y: 2), mur dur de l'autre côté

    const next = resolveExplosion(state, 'b1');

    expect(next.map.tiles[2][3]).toBe(TileType.FLOOR); // mur mou détruit
    // Le mur mou arrête le souffle : la case juste derrière n'est pas touchée.
    expect(next.explosions[0].cells).not.toContainEqual({ x: 4, y: 2 });
    expect(next.map.tiles[2][1]).toBe(TileType.WALL); // mur dur intact
    expect(next.bombs).toHaveLength(0);
    expect(next.explosions).toHaveLength(1);
    expect(next.explosions[0].cells).toContainEqual({ x: 2, y: 2 }); // origine incluse
  });

  it('detonates another bomb caught in the blast as part of the same chain', () => {
    const state = createState();
    state.bombs = [
      { id: 'b1', ownerId: 'player-1', position: { x: 1, y: 1 }, range: 2, timer: 0 },
      { id: 'b2', ownerId: 'player-1', position: { x: 2, y: 1 }, range: 1, timer: 3 },
    ];

    const next = resolveExplosion(state, 'b1');

    expect(next.bombs).toHaveLength(0);
    expect(next.explosions.map((explosion) => explosion.id)).toEqual(
      expect.arrayContaining(['exp-b1', 'exp-b2']),
    );
  });

  it('does nothing if the bomb does not exist', () => {
    const state = createState();

    expect(resolveExplosion(state, 'unknown')).toBe(state);
  });
});

describe('explosion damage to players (#183 point 1)', () => {
  it('kills a player with no health set, using the default of 1 hit point', () => {
    const state = createState();
    state.bombs = [{ id: 'b1', ownerId: 'player-1', position: { x: 1, y: 1 }, range: 0, timer: 0 }];

    const next = resolveExplosion(state, 'b1');

    expect(next.players[0].alive).toBe(false);
    expect(next.players[0].health).toBe(0);
  });

  it('reduces health without killing a player who has more than one hit point', () => {
    const state = createState();
    state.players[0].health = 3;
    state.players[0].maxHealth = 3;
    state.bombs = [{ id: 'b1', ownerId: 'player-1', position: { x: 1, y: 1 }, range: 0, timer: 0 }];

    const next = resolveExplosion(state, 'b1');

    expect(next.players[0].alive).toBe(true);
    expect(next.players[0].health).toBe(2);
  });

  it('reads bomb.damage instead of the default amount', () => {
    const state = createState();
    state.players[0].health = 3;
    state.players[0].maxHealth = 3;
    state.bombs = [
      { id: 'b1', ownerId: 'player-1', position: { x: 1, y: 1 }, range: 0, timer: 0, damage: 2 },
    ];

    const next = resolveExplosion(state, 'b1');

    expect(next.players[0].health).toBe(1);
  });

  it('stacks damage from several bombs hitting the same player in one tick', () => {
    const state: GameState = {
      map: createEmptyMap(3, 3),
      players: [{ id: 'player-1', position: { x: 1, y: 1 }, direction: 'down', speed: 1, alive: true, health: 3, maxHealth: 3 }],
      bombs: [
        { id: 'b1', ownerId: 'player-1', position: { x: 1, y: 0 }, range: 1, timer: 0 },
        { id: 'b2', ownerId: 'player-1', position: { x: 1, y: 2 }, range: 1, timer: 0 },
      ],
      explosions: [],
      status: 'playing',
    };

    const next = tick(state);

    expect(next.players[0].health).toBe(1); // touché par b1 ET b2, 1 dégât chacune
    expect(next.players[0].alive).toBe(true);
  });
});

describe('tick with chain reactions', () => {
  it('resolves a chain reaction between two bombs within the same tick', () => {
    const state = createState();
    state.bombs = [
      { id: 'b1', ownerId: 'player-1', position: { x: 1, y: 1 }, range: 1, timer: 0 },
      { id: 'b2', ownerId: 'player-1', position: { x: 2, y: 1 }, range: 1, timer: 5 },
    ];

    const next = tick(state);

    expect(next.bombs).toHaveLength(0);
    expect(next.explosions).toHaveLength(2);
  });

  it('places then detonates a bomb through placeBomb and tick', () => {
    const withBomb = placeBomb(createState(), 'player-1');
    expect(withBomb.bombs).toHaveLength(1);

    let next = withBomb;
    for (let i = 0; i < 3; i += 1) {
      next = tick(next);
    }

    expect(next.bombs).toHaveLength(0);
    expect(next.explosions).toHaveLength(1);
  });

  it('advances the tick counter from an undefined or existing value', () => {
    const fromUndefined = tick(createState());
    expect(fromUndefined.tick).toBe(1);

    const fromExisting = tick({ ...createState(), tick: 4 });
    expect(fromExisting.tick).toBe(5);
  });
});
