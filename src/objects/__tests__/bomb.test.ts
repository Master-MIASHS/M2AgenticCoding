import { describe, expect, it } from 'vitest';
import type { Bomb } from '../../../types/Bomb';
import type { GameMap } from '../../../types/Map';
import type { GameState } from '../../../types/GameState';
import type { Player } from '../../../types/Player';
import { canPlaceBomb, createBomb } from '../bomb';
import {
  BOMB_DEFAULT_DAMAGE,
  BOMB_DEFAULT_RANGE,
  BOMB_FUSION_TICKS,
} from '../config';

function makePlayer(id: string, alive = true, x = 1, y = 1): Player {
  return { id, position: { x, y }, direction: 'up', speed: 1, alive };
}

function makeBomb(id: string, ownerId: string, x: number, y: number): Bomb {
  return {
    id,
    ownerId,
    position: { x, y },
    range: BOMB_DEFAULT_RANGE,
    timer: BOMB_FUSION_TICKS,
  };
}

// La carte n'est pas utilisée par les règles de pose : fixture minimale.
function makeState(players: Player[], bombs: Bomb[]): GameState {
  return {
    map: {} as GameMap,
    players,
    bombs,
    explosions: [],
    status: 'playing',
  };
}

describe('objects/bomb — canPlaceBomb', () => {
  it("autorise la pose d'un joueur vivant sans bombe active", () => {
    const state = makeState([makePlayer('p1')], []);
    expect(canPlaceBomb(state, 'p1')).toBe(true);
  });

  it('refuse la pose d\'un joueur mort', () => {
    const state = makeState([makePlayer('p1', false)], []);
    expect(canPlaceBomb(state, 'p1')).toBe(false);
  });

  it('refuse la pose pour un id inconnu', () => {
    const state = makeState([makePlayer('p1')], []);
    expect(canPlaceBomb(state, 'ghost')).toBe(false);
  });

  it('refuse la pose au-delà de la capacité par défaut (1)', () => {
    const state = makeState([makePlayer('p1')], [makeBomb('b1', 'p1', 3, 3)]);
    expect(canPlaceBomb(state, 'p1')).toBe(false);
  });

  it('autorise une deuxième bombe avec maxBombs = 2', () => {
    const state = makeState([makePlayer('p1')], [makeBomb('b1', 'p1', 3, 3)]);
    expect(canPlaceBomb(state, 'p1', { maxBombs: 2 })).toBe(true);
  });

  it("refuse la pose si la case du poseur est déjà occupée, même par un autre joueur", () => {
    const state = makeState(
      [makePlayer('p1', true, 1, 1), makePlayer('p2', true, 5, 5)],
      [makeBomb('b1', 'p2', 1, 1)],
    );
    expect(canPlaceBomb(state, 'p1')).toBe(false);
  });
});

describe('objects/bomb — createBomb', () => {
  it('applique les défauts de la config en l\'absence de stats', () => {
    const owner = makePlayer('p1', true, 2, 4);
    const bomb = createBomb(owner);
    expect(bomb.ownerId).toBe('p1');
    expect(bomb.position).toEqual({ x: 2, y: 4 });
    expect(bomb.range).toBe(BOMB_DEFAULT_RANGE);
    expect(bomb.damage).toBe(BOMB_DEFAULT_DAMAGE);
    expect(bomb.timer).toBe(BOMB_FUSION_TICKS);
    expect(bomb.bombType).toBe('normal');
  });

  it('surcharge range et damage via BombStats', () => {
    const owner = makePlayer('p1');
    const bomb = createBomb(owner, undefined, { bombRange: 5, bombDamage: 2 });
    expect(bomb.range).toBe(5);
    expect(bomb.damage).toBe(2);
    // timer inchangé : il vient de la config, pas des stats du poseur
    expect(bomb.timer).toBe(BOMB_FUSION_TICKS);
  });

  it('place la bombe sur une case fournie explicitement', () => {
    const owner = makePlayer('p1', true, 2, 4);
    const bomb = createBomb(owner, { x: 5, y: 6 });
    expect(bomb.position).toEqual({ x: 5, y: 6 });
  });

  it('génère des ids uniques', () => {
    const owner = makePlayer('p1');
    const a = createBomb(owner);
    const b = createBomb(owner);
    expect(a.id).not.toBe(b.id);
    expect(a.id.length).toBeGreaterThan(0);
  });

  it('ne modifie pas le poseur', () => {
    const owner = makePlayer('p1');
    const before = JSON.parse(JSON.stringify(owner));
    createBomb(owner);
    expect(owner).toEqual(before);
  });
});
