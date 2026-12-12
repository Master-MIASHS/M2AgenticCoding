import { describe, expect, it, vi } from 'vitest';
import type { Player } from '../../types/Player';
import { createEmptyMap } from '../../src/generation/grid';

// Espion sur le pilote des ennemis : on vérifie la durée de tick qu'il reçoit.
const driver = vi.hoisted(() => ({ calls: [] as { dt?: number }[] }));
vi.mock('../../src/bots/driver', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../src/bots/driver')>();
  return {
    ...original,
    stepEnemies: (...args: Parameters<typeof original.stepEnemies>) => {
      driver.calls.push(args[1] ?? {});
      return original.stepEnemies(...args);
    },
  };
});

const { GameController } = await import('../../src/controller/GameController');

describe('GameController — temps transmis aux ennemis', () => {
  it('passe la vraie durée du tick (tickMs) au pilote des ennemis', () => {
    const player: Player = { id: 'p1', position: { x: 0, y: 0 }, direction: 'down', speed: 1, alive: true };
    const controller = new GameController(createEmptyMap(3, 3), [player], { tickMs: 750 });

    controller.step();

    expect(driver.calls.at(-1)?.dt).toBe(750);
  });
});
