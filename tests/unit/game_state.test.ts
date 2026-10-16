import type { GameState } from '../../types/GameState';
import { movePlayer, placeBomb, tick } from '../../src/core/actions';
import { createInitialState } from '../../src/core/state';
import { createEmptyMap } from '../../src/generation/grid';

describe('GameState', () => {
  it('should move player correctly', () => {
    const initialState: GameState = {
      map: { width: 15, height: 13, tiles: [], spawnPoints: [] },
      players: [{ id: '1', position: { x: 0, y: 0 }, direction: 'right', speed: 1, alive: true }],
      bombs: [],
      explosions: [],
      status: 'playing',
    };
    const newState = movePlayer(initialState, '1', 'right');
    expect(newState.players[0].position.x).toBe(1);
  });

  it('should place bomb correctly', () => {
    const initialState: GameState = {
      map: { width: 15, height: 13, tiles: [], spawnPoints: [] },
      players: [{ id: '1', position: { x: 0, y: 0 }, direction: 'right', speed: 1, alive: true }],
      bombs: [],
      explosions: [],
      status: 'playing',
    };
    const newState = placeBomb(initialState, '1');
    expect(newState.bombs.length).toBe(1);
    expect(newState.bombs[0].position).toEqual({ x: 0, y: 0 });
  });

  it('should explode bomb after delay', () => {
    const initialState: GameState = {
      map: { width: 15, height: 13, tiles: [], spawnPoints: [] },
      players: [{ id: '1', position: { x: 0, y: 0 }, direction: 'right', speed: 1, alive: true }],
      bombs: [{ id: '1', ownerId: '1', position: { x: 0, y: 0 }, range: 3, timer: 0 }],
      explosions: [],
      status: 'playing',
    };
    const newState = tick(initialState);
    expect(newState.bombs.length).toBe(0);
    expect(newState.explosions.length).toBeGreaterThan(0);
  });

  it('should not reuse a bomb id after the previous bomb expires', () => {
    let state = createInitialState(createEmptyMap(7, 7), [
      { id: '1', position: { x: 1, y: 1 }, direction: 'right', speed: 1, alive: true },
    ]);

    state = placeBomb(state, '1');
    expect(state.bombs).toHaveLength(1);
    const firstBomb = state.bombs[0];
    const firstId = firstBomb.id;

    // Leave the explosion's cross using public actions, so the player survives.
    state = movePlayer(state, '1', 'right');
    state = movePlayer(state, '1', 'down');
    expect(state.players[0].position).toEqual({ x: 2, y: 2 });

    // A bomb at timer 0 explodes on the following tick.
    for (let elapsed = 0; elapsed <= firstBomb.timer; elapsed++) {
      state = tick(state);
    }
    expect(state.bombs).toHaveLength(0);
    expect(state.explosions).toHaveLength(1);
    expect(state.explosions[0].position).toEqual(firstBomb.position);

    state = tick(state);
    expect(state.explosions).toHaveLength(0);
    expect(state.players[0].alive).toBe(true);
    expect(state.status).toBe('playing');

    state = placeBomb(state, '1');
    expect(state.bombs).toHaveLength(1);
    const secondId = state.bombs[0].id;
    expect(secondId).not.toBe(firstId);
  });
});
