import { describe, expect, it } from 'vitest';
import type { GameState } from '../../../types/GameState';
import type { Character } from '../../characters/characterModel';
import { createEmptyMap } from '../../generation/grid';
import { EFFECT_DURATIONS } from '../../objects/config';
import { createBoostItem } from '../../objects/items';
import { movePlayer, tick } from '../actions';

function createState(): GameState {
  return {
    map: createEmptyMap(6, 3),
    players: [{ id: 'p1', position: { x: 0, y: 1 }, direction: 'right', speed: 1, alive: true }],
    bombs: [],
    explosions: [],
    items: [],
    status: 'playing',
  };
}

const p1 = (state: GameState) => state.players[0] as Character;

function ticks(state: GameState, count: number): GameState {
  let next = state;
  for (let i = 0; i < count; i += 1) {
    next = tick(next);
  }
  return next;
}

describe('boosts temporaires : vitesse et bouclier expirent', () => {
  it('speed_up : vitesse 1.5, puis retour à 1 après EFFECT_DURATIONS.speed ticks', () => {
    const state = createState();
    state.items = [createBoostItem('s', { x: 1, y: 1 }, 'speed_up')];

    const boosted = movePlayer(state, 'p1', 'right');
    expect(p1(boosted).speed).toBe(1.5);
    expect(p1(boosted).boostTimers).toEqual({ speed: EFFECT_DURATIONS.speed });

    const almost = ticks(boosted, EFFECT_DURATIONS.speed - 1);
    expect(p1(almost).speed).toBe(1.5);
    expect(p1(almost).boostTimers).toEqual({ speed: 1 });

    const expired = tick(almost);
    expect(p1(expired).speed).toBe(1);
    expect(p1(expired).boostTimers).toBeUndefined();
    expect(p1(expired).boostBase).toBeUndefined();
  });

  it('deux speed_up ne cumulent pas : la durée est rafraîchie, la vitesse reste 1.5', () => {
    const state = createState();
    state.items = [
      createBoostItem('s1', { x: 1, y: 1 }, 'speed_up'),
      createBoostItem('s2', { x: 2, y: 1 }, 'speed_up'),
    ];

    const first = movePlayer(state, 'p1', 'right');
    const later = ticks(first, 5);
    const second = movePlayer(later, 'p1', 'right');

    expect(p1(second).speed).toBe(1.5);
    expect(p1(second).boostTimers).toEqual({ speed: EFFECT_DURATIONS.speed });

    const almost = ticks(second, EFFECT_DURATIONS.speed - 1);
    expect(p1(almost).speed).toBe(1.5);
    expect(p1(tick(almost)).speed).toBe(1);
  });

  it('shield : bouclier posé puis retiré après EFFECT_DURATIONS.shield ticks', () => {
    const state = createState();
    state.items = [createBoostItem('sh', { x: 1, y: 1 }, 'shield')];

    const shielded = movePlayer(state, 'p1', 'right');
    expect(p1(shielded).shield).toBe(2);

    const almost = ticks(shielded, EFFECT_DURATIONS.shield - 1);
    expect(p1(almost).shield).toBe(2);

    const expired = tick(almost);
    expect(p1(expired).shield).toBe(0);
    expect(p1(expired).boostTimers).toBeUndefined();
  });

  it('vitesse et bouclier ont chacun leur minuteur', () => {
    const state = createState();
    state.items = [
      createBoostItem('s', { x: 1, y: 1 }, 'speed_up'),
      createBoostItem('sh', { x: 2, y: 1 }, 'shield'),
    ];

    const first = ticks(movePlayer(state, 'p1', 'right'), 3);
    const both = movePlayer(first, 'p1', 'right');
    expect(p1(both).boostTimers).toEqual({
      speed: EFFECT_DURATIONS.speed - 3,
      shield: EFFECT_DURATIONS.shield,
    });

    const speedGone = ticks(both, EFFECT_DURATIONS.speed - 3);
    expect(p1(speedGone).speed).toBe(1);
    expect(p1(speedGone).shield).toBe(2);
    expect(p1(speedGone).boostTimers).toEqual({ shield: 3 });
  });

  it('ne touche pas un joueur sans boost temporaire', () => {
    const state = createState();
    const next = tick(state);
    expect(next.players[0]).toBe(state.players[0]);
  });
});
