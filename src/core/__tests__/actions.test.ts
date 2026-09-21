import { describe, expect, it } from 'vitest';
import { createEmptyMap } from '../../generation/grid';
import { TileType } from '../../../types/Map';
import type { GameState } from '../../../types/GameState';
import { GameStatus } from '../../../types/GameState';
import { movePlayer } from '../actions';

function createState(): GameState {
  return {
    map: createEmptyMap(3, 3),
    players: [
      {
        id: 'player-1',
        position: { x: 1, y: 1 },
        direction: 'DOWN',
        speed: 1,
        alive: true,
        bombCount: 1,
        bombRange: 2,
      },
    ],
    bombs: [],
    explosions: [],
    status: GameStatus.RUNNING,
  };
}

describe('movePlayer', () => {
  it('moves an alive player and updates its direction immutably', () => {
    const state = createState();

    const nextState = movePlayer(state, 'player-1', 'RIGHT');

    expect(nextState.players[0]).toMatchObject({
      position: { x: 2, y: 1 },
      direction: 'RIGHT',
    });
    expect(state.players[0].position).toEqual({ x: 1, y: 1 });
    expect(nextState).not.toBe(state);
  });

  it('does not move through walls or outside the map', () => {
    const state = createState();
    state.map.tiles[1][2] = TileType.WALL;
    const edgeState = createState();
    edgeState.players[0].position = { x: 0, y: 0 };

    const blockedByWall = movePlayer(state, 'player-1', 'RIGHT');
    const blockedByBounds = movePlayer(edgeState, 'player-1', 'UP');

    expect(blockedByWall).toBe(state);
    expect(blockedByBounds).toBe(edgeState);
  });

  it('ignores unknown or dead players', () => {
    const state = createState();
    state.players[0].alive = false;

    expect(movePlayer(state, 'player-1', 'RIGHT')).toBe(state);
    expect(movePlayer(state, 'missing-player', 'RIGHT')).toBe(state);
  });
});
