import type { GameState } from '../../types/GameState';
import { movePlayer, placeBomb, tick } from '../../src/core/actions';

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
});
