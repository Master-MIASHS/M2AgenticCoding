import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameMap } from '../../types/Map';
import { TileType } from '../../types/Map';
import type { Player } from '../../types/Player';
import { GameController } from '../../src/controller/GameController';
import { spawnBot } from '../../src/bots/registry';
import { ADVANCE_TIME_MS } from '../../src/objects/config';

const map: GameMap = {
  width: 3,
  height: 3,
  tiles: [
    [TileType.FLOOR, TileType.FLOOR, TileType.FLOOR],
    [TileType.FLOOR, TileType.WALL, TileType.FLOOR],
    [TileType.FLOOR, TileType.FLOOR, TileType.FLOOR],
  ],
  spawnPoints: [],
};

function makePlayers(): Player[] {
  return [
    { id: 'p1', position: { x: 0, y: 0 }, direction: 'down', speed: 1, alive: true },
    { id: 'p2', position: { x: 2, y: 2 }, direction: 'up', speed: 1, alive: true },
  ];
}

describe('GameController', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('à chaque pas, fait agir les ennemis vivants via leur stratégie', () => {
    const wide: GameMap = {
      width: 7,
      height: 3,
      tiles: [Array(7).fill(TileType.FLOOR), Array(7).fill(TileType.FLOOR), Array(7).fill(TileType.FLOOR)],
      spawnPoints: [],
    };
    const player: Player = { id: 'p1', position: { x: 0, y: 1 }, direction: 'down', speed: 1, alive: true };
    const tracker = spawnBot('tracker', 'enemy-tracker-1', { x: 6, y: 1 });
    const controller = new GameController(wide, [player], { enemies: [tracker] });

    for (let i = 0; i < 4; i += 1) controller.step();

    const moved = controller.getState().enemies?.[0];
    expect(moved?.position).not.toEqual({ x: 6, y: 1 });
    expect(moved!.position.x).toBeLessThan(6);
  });

  it('démarre avec les ennemis passés en option, et aucun par défaut', () => {
    const ghost = spawnBot('ghost', 'enemy-ghost-1', { x: 2, y: 2 });
    expect(new GameController(map, makePlayers(), { enemies: [ghost] }).getState().enemies).toEqual([ghost]);
    expect(new GameController(map, makePlayers()).getState().enemies).toEqual([]);
  });

  it("crée l'état initial via le Core", () => {
    const controller = new GameController(map, makePlayers());
    const state = controller.getState();
    expect(state.status).toBe('playing');
    expect(state.players).toHaveLength(2);
    expect(state.bombs).toEqual([]);
  });

  it("subscribe() envoie l'état courant immédiatement, puis chaque changement", () => {
    const controller = new GameController(map, makePlayers());
    const listener = vi.fn();
    controller.subscribe(listener);
    expect(listener).toHaveBeenCalledTimes(1);

    controller.movePlayer('p1', 'right');
    expect(listener).toHaveBeenCalledTimes(2);
    expect(listener.mock.lastCall?.[0].players[0].position).toEqual({ x: 1, y: 0 });
  });

  it('ne notifie pas quand le Core refuse une intention (mur)', () => {
    const controller = new GameController(map, makePlayers());
    controller.movePlayer('p1', 'right');
    const listener = vi.fn();
    controller.subscribe(listener);

    controller.movePlayer('p1', 'down'); // (1,1) est un mur
    expect(listener).toHaveBeenCalledTimes(1);
    expect(controller.getState().players[0].position).toEqual({ x: 1, y: 0 });
  });

  it("un abonné ajouté pendant une notification n'est appelé qu'une fois pour cet état", () => {
    const controller = new GameController(map, makePlayers());
    const late = vi.fn();
    let added = false;
    controller.subscribe(() => {
      if (!added && controller.getState().players[0].position.x === 1) {
        added = true;
        controller.subscribe(late);
      }
    });

    controller.movePlayer('p1', 'right');
    expect(late).toHaveBeenCalledTimes(1);

    controller.movePlayer('p1', 'right');
    expect(late).toHaveBeenCalledTimes(2);
  });

  it("le désabonnement coupe les notifications", () => {
    const controller = new GameController(map, makePlayers());
    const listener = vi.fn();
    const unsubscribe = controller.subscribe(listener);
    unsubscribe();

    controller.placeBomb('p1');
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('placeBomb() transmet la bombe au Core', () => {
    const controller = new GameController(map, makePlayers());
    controller.placeBomb('p2');
    expect(controller.getState().bombs).toHaveLength(1);
    expect(controller.getState().bombs[0].ownerId).toBe('p2');
  });

  it('start() appelle tick() du Core à chaque intervalle, stop() arrête la boucle', () => {
    const controller = new GameController(map, makePlayers(), { tickMs: 100 });
    controller.placeBomb('p1');
    controller.start();
    expect(controller.isRunning()).toBe(true);

    vi.advanceTimersByTime(100);
    expect(controller.getState().bombs[0].timer).toBe(2);

    controller.stop();
    vi.advanceTimersByTime(1000);
    expect(controller.isRunning()).toBe(false);
    expect(controller.getState().bombs[0].timer).toBe(2);
  });

  it('fait avancer le temps fin (invincibilité) toutes les ADVANCE_TIME_MS, arrêté par stop() et destroy()', () => {
    const players = makePlayers().map((p) => (p.id === 'p1' ? { ...p, invincibleMs: 1500 } : p));
    const controller = new GameController(map, players);
    const invincibleMs = () => controller.getState().players[0].invincibleMs;

    vi.advanceTimersByTime(500);
    expect(invincibleMs()).toBe(1500); // boucle pas démarrée

    controller.start();
    vi.advanceTimersByTime(ADVANCE_TIME_MS);
    expect(invincibleMs()).toBe(1500 - ADVANCE_TIME_MS);
    vi.advanceTimersByTime(4 * ADVANCE_TIME_MS);
    expect(invincibleMs()).toBe(1500 - 5 * ADVANCE_TIME_MS);

    controller.stop();
    vi.advanceTimersByTime(1000);
    expect(invincibleMs()).toBe(1000);

    controller.start();
    vi.advanceTimersByTime(5000);
    expect(invincibleMs()).toBe(0); // jamais sous 0

    const other = new GameController(map, players);
    other.start();
    other.destroy();
    vi.advanceTimersByTime(1000);
    expect(other.getState().players[0].invincibleMs).toBe(1500);
    expect(vi.getTimerCount()).toBe(2); // seule `controller` tourne encore (tick + temps fin)
    controller.stop();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('fait exploser une bombe après le délai du Core', () => {
    const controller = new GameController(map, makePlayers(), { tickMs: 100 });
    controller.placeBomb('p1');
    controller.start();

    vi.advanceTimersByTime(400);
    expect(controller.getState().bombs).toHaveLength(0);
    expect(controller.getState().explosions).toHaveLength(1);
  });

  it('notifie la fin de partie une seule fois avec le vainqueur et arrête la boucle', () => {
    const controller = new GameController(map, makePlayers(), { tickMs: 100 });
    const onGameOver = vi.fn();
    controller.onGameOver(onGameOver);

    // p1 descend en (0,2), dans la ligne de la bombe ; p2 la pose en (2,2)
    // puis se met à l'abri en (1,0), hors de la croix d'explosion.
    controller.movePlayer('p1', 'down');
    controller.movePlayer('p1', 'down');
    controller.placeBomb('p2');
    controller.movePlayer('p2', 'up');
    controller.movePlayer('p2', 'up');
    controller.movePlayer('p2', 'left');
    controller.start();
    vi.advanceTimersByTime(1000);

    expect(controller.getState().status).toBe('won');
    expect(onGameOver).toHaveBeenCalledTimes(1);
    expect(onGameOver.mock.lastCall?.[0]).toBe('p2');
    expect(controller.isRunning()).toBe(false);

    controller.step();
    expect(onGameOver).toHaveBeenCalledTimes(1);
  });

  it("n'annonce pas de vainqueur quand tous les joueurs meurent", () => {
    const controller = new GameController(map, makePlayers());
    const onGameOver = vi.fn();
    controller.onGameOver(onGameOver);

    // p1 en (0,2) et p2 reste sur sa bombe en (2,2) : la même ligne explose.
    controller.movePlayer('p1', 'down');
    controller.movePlayer('p1', 'down');
    controller.placeBomb('p2');
    for (let i = 0; i < 4; i += 1) {
      controller.step();
    }

    expect(controller.getState().status).toBe('lost');
    expect(onGameOver).toHaveBeenCalledWith(null, controller.getState());
  });

  it('destroy() arrête la boucle et vide les abonnés', () => {
    const controller = new GameController(map, makePlayers(), { tickMs: 100 });
    const listener = vi.fn();
    controller.subscribe(listener);
    controller.start();
    controller.destroy();

    controller.placeBomb('p1');
    vi.advanceTimersByTime(500);
    expect(controller.isRunning()).toBe(false);
    expect(listener).toHaveBeenCalledTimes(1);
  });
  describe('pause', () => {
    it('ne fait passer aucun tick ni temps fin pendant 10 s de pause, et garde le même état', () => {
      const players = makePlayers().map((p) => (p.id === 'p1' ? { ...p, invincibleMs: 1500 } : p));
      const controller = new GameController(map, players, { tickMs: 100 });
      controller.placeBomb('p2');
      controller.start();
      vi.advanceTimersByTime(100);
      const before = controller.getState();
      const listener = vi.fn();
      controller.subscribe(listener);
      listener.mockClear();

      controller.pause();
      vi.advanceTimersByTime(10_000);

      expect(controller.isPaused()).toBe(true);
      expect(controller.getState()).toBe(before);
      expect(listener).not.toHaveBeenCalled();
      expect(vi.getTimerCount()).toBe(0);
    });

    it('ignore les déplacements et les bombes, et annule le pas en attente', () => {
      const controller = new GameController(map, makePlayers(), { moveDelayMs: 150 });
      controller.start();
      controller.movePlayer('p1', 'right');
      controller.movePlayer('p1', 'right'); // trop tôt : retenu
      const before = controller.getState();

      controller.pause();
      controller.movePlayer('p2', 'up');
      controller.placeBomb('p2');
      vi.advanceTimersByTime(500);

      expect(controller.getState()).toBe(before);
      expect(controller.getState().players[0].position).toEqual({ x: 1, y: 0 });

      controller.resume();
      vi.advanceTimersByTime(500);
      expect(controller.getState().players[0].position).toEqual({ x: 1, y: 0 });
    });

    it('reprend normalement sans rattraper le temps passé en pause', () => {
      const controller = new GameController(map, makePlayers(), { tickMs: 100 });
      controller.placeBomb('p1');
      controller.start();
      vi.advanceTimersByTime(50);
      controller.pause();
      vi.advanceTimersByTime(10_000);

      controller.resume();
      expect(controller.isPaused()).toBe(false);
      expect(controller.isRunning()).toBe(true);
      expect(controller.getState().bombs[0].timer).toBe(3);
      vi.advanceTimersByTime(99);
      expect(controller.getState().bombs[0].timer).toBe(3);
      vi.advanceTimersByTime(1);
      expect(controller.getState().bombs[0].timer).toBe(2);

      controller.movePlayer('p2', 'up');
      expect(controller.getState().players[1].position).toEqual({ x: 2, y: 1 });
    });

    it('double pause et double reprise sont idempotentes ; togglePause alterne', () => {
      const controller = new GameController(map, makePlayers(), { tickMs: 100 });
      const onPause = vi.fn();
      controller.subscribePause(onPause);
      expect(onPause.mock.calls).toEqual([[false]]);
      controller.start();

      controller.pause();
      controller.pause();
      expect(vi.getTimerCount()).toBe(0);
      controller.resume();
      controller.resume();
      expect(vi.getTimerCount()).toBe(2);
      controller.togglePause();
      expect(controller.isPaused()).toBe(true);
      controller.togglePause();
      expect(controller.isPaused()).toBe(false);

      expect(onPause.mock.calls).toEqual([[false], [true], [false], [true], [false]]);
    });

    it("n'a aucun effet une fois la partie finie", () => {
      const players = makePlayers();
      players[1].alive = false;
      const controller = new GameController(map, players);
      controller.step();
      expect(controller.getState().status).toBe('won');

      controller.pause();
      expect(controller.isPaused()).toBe(false);
    });

    it('une reprise ne lance pas une boucle qui ne tournait pas encore', () => {
      const controller = new GameController(map, makePlayers());
      controller.pause();
      controller.resume();
      expect(controller.isRunning()).toBe(false);

      controller.pause();
      controller.start(); // la scène est prête pendant la pause : on attend la reprise
      expect(controller.isRunning()).toBe(false);
      controller.resume();
      expect(controller.isRunning()).toBe(true);
    });

    it('destroy() libère aussi les abonnés à la pause', () => {
      const controller = new GameController(map, makePlayers());
      const onPause = vi.fn();
      controller.subscribePause(onPause);
      controller.destroy();
      controller.pause();
      expect(onPause).toHaveBeenCalledTimes(1);
    });
  });
});
