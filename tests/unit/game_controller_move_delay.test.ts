import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Player } from '../../types/Player';
import { GameController } from '../../src/controller/GameController';
import { createEmptyMap } from '../../src/generation/grid';
import { TileType } from '../../types/Map';

function player(id: string, x: number, y: number): Player {
  return { id, position: { x, y }, direction: 'down', speed: 1, alive: true };
}

function setup(moveDelayMs: number | undefined) {
  const map = createEmptyMap(8, 8);
  const controller = new GameController(map, [player('p1', 1, 1), player('p2', 6, 6)], {
    moveDelayMs,
  });
  return {
    controller,
    advance: (ms: number) => vi.advanceTimersByTime(ms),
    position: (id: string) => controller.getState().players.find((p) => p.id === id)?.position,
  };
}

describe('GameController — délai entre deux pas', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('retarde un pas qui arrive avant la fin du délai', () => {
    const { controller, advance, position } = setup(150);

    controller.movePlayer('p1', 'right');
    advance(100);
    controller.movePlayer('p1', 'right');
    expect(position('p1')).toEqual({ x: 2, y: 1 });

    advance(50);
    expect(position('p1')).toEqual({ x: 3, y: 1 });
  });

  it('accepte directement le pas suivant une fois le délai écoulé', () => {
    const { controller, advance, position } = setup(150);

    controller.movePlayer('p1', 'right');
    advance(150);
    controller.movePlayer('p1', 'right');

    expect(position('p1')).toEqual({ x: 3, y: 1 });
  });

  it('la dernière direction demandée trop tôt remplace la précédente', () => {
    const { controller, advance, position } = setup(150);

    controller.movePlayer('p1', 'right');
    advance(40);
    controller.movePlayer('p1', 'down');
    advance(40);
    controller.movePlayer('p1', 'right');
    expect(position('p1')).toEqual({ x: 2, y: 1 });

    advance(70);
    expect(position('p1')).toEqual({ x: 3, y: 1 });

    advance(500);
    expect(position('p1')).toEqual({ x: 3, y: 1 });
  });

  it("après un martelage, le personnage ne fait qu'un seul pas de plus", () => {
    const { controller, advance, position } = setup(150);

    controller.movePlayer('p1', 'right');
    for (const direction of ['down', 'right', 'down', 'right', 'down'] as const) {
      advance(20);
      controller.movePlayer('p1', direction);
    }

    advance(50);
    expect(position('p1')).toEqual({ x: 2, y: 2 });

    advance(500);
    expect(position('p1')).toEqual({ x: 2, y: 2 });
  });

  it('un pas retenu refusé par le Core (mur) ne démarre pas le délai', () => {
    const { controller, advance, position } = setup(150);
    controller.getState().map.tiles[0][2] = TileType.WALL;

    controller.movePlayer('p1', 'right');
    controller.movePlayer('p1', 'up');
    advance(150);
    expect(position('p1')).toEqual({ x: 2, y: 1 });

    controller.movePlayer('p1', 'down');
    expect(position('p1')).toEqual({ x: 2, y: 2 });
  });

  it('ne notifie les abonnés qu’à l’application du pas retenu', () => {
    const { controller, advance } = setup(150);
    const listener = vi.fn();

    controller.movePlayer('p1', 'right');
    controller.subscribe(listener);
    listener.mockClear();
    advance(10);
    controller.movePlayer('p1', 'right');
    expect(listener).not.toHaveBeenCalled();

    advance(140);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('compte le délai séparément pour chaque joueur', () => {
    const { controller, position } = setup(150);

    controller.movePlayer('p1', 'right');
    controller.movePlayer('p2', 'left');

    expect(position('p1')).toEqual({ x: 2, y: 1 });
    expect(position('p2')).toEqual({ x: 5, y: 6 });
  });

  it('ne démarre pas le délai quand le Core refuse le pas (mur)', () => {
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

  it('destroy() annule la direction retenue', () => {
    const { controller, advance, position } = setup(150);

    controller.movePlayer('p1', 'right');
    controller.movePlayer('p1', 'down');
    controller.destroy();
    advance(500);

    expect(position('p1')).toEqual({ x: 2, y: 1 });
  });
  it('divise le délai par la vitesse du joueur, et le rétablit quand le boost expire', () => {
    const map = createEmptyMap(8, 8);
    const fast: Player = {
      ...player('p1', 1, 1),
      speed: 1.5,
      boostTimers: { speed: 1 },
      boostBase: { speed: 1 },
    };
    const controller = new GameController(map, [fast, player('p2', 6, 6)], { moveDelayMs: 150 });
    const position = () => controller.getState().players[0].position;

    controller.movePlayer('p1', 'right');
    vi.advanceTimersByTime(100);
    controller.movePlayer('p1', 'right');
    expect(position()).toEqual({ x: 3, y: 1 }); // 150 / 1,5 = 100 ms

    controller.step(); // le boost de vitesse expire : retour à speed 1
    expect(controller.getState().players[0].speed).toBe(1);
    vi.advanceTimersByTime(150);
    controller.movePlayer('p1', 'right');
    controller.movePlayer('p1', 'right');
    expect(position()).toEqual({ x: 4, y: 1 });
    vi.advanceTimersByTime(149);
    expect(position()).toEqual({ x: 4, y: 1 });
    vi.advanceTimersByTime(1);
    expect(position()).toEqual({ x: 5, y: 1 });
  });

  it.each([0, -1, Number.NaN])('traite une vitesse %s comme 1', (speed) => {
    const map = createEmptyMap(8, 8);
    const controller = new GameController(map, [{ ...player('p1', 1, 1), speed }], { moveDelayMs: 150 });
    controller.movePlayer('p1', 'right');
    vi.advanceTimersByTime(149);
    controller.movePlayer('p1', 'right');
    expect(controller.getState().players[0].position).toEqual({ x: 2, y: 1 });
    vi.advanceTimersByTime(1);
    expect(controller.getState().players[0].position).toEqual({ x: 3, y: 1 });
  });
});
