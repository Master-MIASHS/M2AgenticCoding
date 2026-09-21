import { describe, expect, it } from 'vitest';
import type { Direction } from '../../../types/Direction';
import type { Player } from '../../../types/Player';

describe('Player shared contract', () => {
  it('represents a grid player without rendering dependencies', () => {
    const direction: Direction = 'UP';
    const player: Player = {
      id: 'player-1',
      position: { x: 2, y: 3 },
      direction,
      speed: 1,
      alive: true,
      bombCount: 1,
      bombRange: 2,
    };

    expect(player).toEqual({
      id: 'player-1',
      position: { x: 2, y: 3 },
      direction: 'UP',
      speed: 1,
      alive: true,
      bombCount: 1,
      bombRange: 2,
    });
  });
});
