import { describe, expect, it } from "vitest";
import { createEmptyMap } from "../../generation/grid";
import { createInitialState } from "../state";
import type { Player, Bomb, Explosion } from "../state";

describe("Player", () => {
  it("accepts a valid shape", () => {
    const player: Player = {
      id: "p1",
      position: { x: 0, y: 0 },
      direction: "down",
      speed: 1,
      alive: true,
    };

    expect(player.alive).toBe(true);
  });
});

describe("Bomb", () => {
  it("accepts a valid shape", () => {
    const bomb: Bomb = {
      id: "b1",
      ownerId: "p1",
      position: { x: 2, y: 3 },
      range: 2,
      timer: 3,
    };

    expect(bomb.ownerId).toBe("p1");
  });
});

describe("Explosion", () => {
  it("accepts a valid shape", () => {
    const explosion: Explosion = {
      id: "e1",
      position: { x: 2, y: 3 },
      range: 2,
    };

    expect(explosion.position).toEqual({ x: 2, y: 3 });
  });
});

describe("createInitialState", () => {
  it("starts with no players, bombs or explosions", () => {
    const map = createEmptyMap(5, 5);

    const state = createInitialState(map, []);

    expect(state.map).toBe(map);
    expect(state.players).toEqual([]);
    expect(state.bombs).toEqual([]);
    expect(state.explosions).toEqual([]);
  });

  it("starts in playing status", () => {
    const state = createInitialState(createEmptyMap(3, 3), []);

    expect(state.status).toBe('playing');
  });

  it("starts with no enemies and tick 0 by default", () => {
    const state = createInitialState(createEmptyMap(3, 3), []);

    expect(state.enemies).toEqual([]);
    expect(state.tick).toBe(0);
  });

  it("accepts an initial list of enemies", () => {
    const ghost = {
      id: "ghost-1",
      type: "ghost",
      difficulty: "Facile" as const,
      position: { x: 1, y: 1 },
      stats: { speed: 0.5, hp: 1, damage: 1 },
      abilities: ["can_pass_through_destructible_wall" as const],
      alive: true,
    };

    const state = createInitialState(createEmptyMap(3, 3), [], [ghost]);

    expect(state.enemies).toEqual([ghost]);
  });
});
