import { describe, expect, it } from 'vitest';
import type { Player } from '../../types/Player';
import { GameController } from '../../src/controller/GameController';
import { createEmptyMap } from '../../src/generation/grid';
import { DEFAULT_SUDDEN_DEATH } from '../../src/objects/config';

function player(id: string, x: number, y: number): Player {
  return { id, position: { x, y }, direction: 'down', speed: 1, alive: true };
}

describe('GameController — règles optionnelles de la partie', () => {
  it('sans règles, l’état initial est celui d’avant (aucune règle optionnelle active)', () => {
    const controller = new GameController(createEmptyMap(7, 7), [player('p1', 1, 1)]);
    const state = controller.getState();

    expect(state.suddenDeath).toBeUndefined();
    expect(state.crateContents).toBeUndefined();
    expect(state.stats).toBeUndefined();
  });

  it('transmet les règles à createInitialState : mort subite, contenu des caisses, statistiques', () => {
    const crateContents = { '3,3': 'item' as const, '4,3': 'trap' as const };
    const controller = new GameController(createEmptyMap(7, 7), [player('p1', 1, 1)], {
      rules: { suddenDeath: DEFAULT_SUDDEN_DEATH, crateContents, trackStats: true },
    });
    const state = controller.getState();

    expect(state.suddenDeath).toEqual(DEFAULT_SUDDEN_DEATH);
    expect(state.crateContents).toEqual(crateContents);
    expect(state.stats).toEqual({ enemiesKilled: {}, cratesDestroyed: {}, itemsPicked: {} });
  });
});
