import { describe, expect, it, vi } from 'vitest';
import type { Player } from '../../types/Player';
import { GameController } from '../../src/controller/GameController';
import { createEmptyMap } from '../../src/generation/grid';
import { TileType } from '../../types/Map';

function player(id: string, x: number, y: number): Player {
  return { id, position: { x, y }, direction: 'down', speed: 1, alive: true };
}

function setup(moveDelayMs: number | undefined) {
  let clock = 1000;
  const map = createEmptyMap(8, 8);
  const controller = new GameController(map, [player('p1', 1, 1), player('p2', 6, 6)], {
    moveDelayMs,
    now: () => clock,
  });
  return {
    controller,
    advance: (ms: number) => {
      clock += ms;
    },
    position: (id: string) => controller.getState().players.find((p) => p.id === id)?.position,
  };
}

describe('GameController — délai entre deux pas', () => {
  it('ignore un pas qui arrive avant la fin du délai', () => {
    const { controller, advance, position } = setup(150);

    controller.movePlayer('p1', 'right');
    advance(100);
    controller.movePlayer('p1', 'right');

    expect(position('p1')).toEqual({ x: 2, y: 1 });
  });

  it('accepte le pas suivant une fois le délai écoulé', () => {
    const { controller, advance, position } = setup(150);

    controller.movePlayer('p1', 'right');
    advance(150);
    controller.movePlayer('p1', 'right');

    expect(position('p1')).toEqual({ x: 3, y: 1 });
  });

  it('ne notifie pas les abonnés pour un pas ignoré', () => {
    const { controller, advance } = setup(150);
    const listener = vi.fn();

    controller.movePlayer('p1', 'right');
    controller.subscribe(listener);
    listener.mockClear();
    advance(10);
    controller.movePlayer('p1', 'right');

    expect(listener).not.toHaveBeenCalled();
  });

  it('compte le délai séparément pour chaque joueur', () => {
    const { controller, position } = setup(150);

    controller.movePlayer('p1', 'right');
    controller.movePlayer('p2', 'left');

    expect(position('p1')).toEqual({ x: 2, y: 1 });
    expect(position('p2')).toEqual({ x: 5, y: 6 });
  });

  it("ne démarre pas le délai quand le Core refuse le pas (mur)", () => {
    const { controller, advance, position } = setup(150);
    controller.getState().map.tiles[1][2] = TileType.WALL;

    controller.movePlayer('p1', 'right');
    advance(10);
    controller.movePlayer('p1', 'down');

    expect(position('p1')).toEqual({ x: 1, y: 2 });
  });

  it('un pas tous les 160 ms passe toujours avec un délai de 150 ms', () => {
    const { controller, advance, position } = setup(150);

    for (let step = 0; step < 5; step += 1) {
      controller.movePlayer('p1', 'down');
      advance(160);
    }

    expect(position('p1')).toEqual({ x: 1, y: 6 });
  });

  it("n'applique aucun délai par défaut", () => {
    const { controller, position } = setup(undefined);

    controller.movePlayer('p1', 'right');
    controller.movePlayer('p1', 'right');
    controller.movePlayer('p1', 'right');

    expect(position('p1')).toEqual({ x: 4, y: 1 });
  });
});
