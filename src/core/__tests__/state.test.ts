import { describe, expect, it } from "vitest";
import { createEmptyMap } from "../../generation/grid";
import { createInitialState, GameStatus } from "../state";
import type { Player, Bomb, Explosion } from "../state";

describe("Player", () => {
  it("accepts a valid shape", () => {
    const player: Player = {
      id: "p1",
      position: { x: 0, y: 0 },
      direction: "DOWN",
      speed: 1,
      alive: true,
      bombCount: 1,
      bombRange: 2,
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
      bombId: "b1",
      cells: [{ x: 2, y: 3 }],
      remaining: 1,
    };

    expect(explosion.cells).toHaveLength(1);
  });
});

describe("createInitialState", () => {
  it("starts with no players, bombs or explosions", () => {
    const map = createEmptyMap(5, 5);

    const state = createInitialState(map);

    expect(state.map).toBe(map);
    expect(state.players).toEqual([]);
    expect(state.bombs).toEqual([]);
    expect(state.explosions).toEqual([]);
  });

  it("starts in WAITING status", () => {
    const state = createInitialState(createEmptyMap(3, 3));

    expect(state.status).toBe(GameStatus.WAITING);
  });
});
