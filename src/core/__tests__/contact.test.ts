import { describe, expect, it } from 'vitest';
import { createEmptyMap } from '../../generation/grid';
import type { GameState } from '../../../types/GameState';
import type { Player } from '../../../types/Player';
import { ADVANCE_TIME_MS, INVINCIBILITY_MS, PLAYER_MAX_HEALTH } from '../../objects/config';
import { advanceTime, moveEnemy, movePlayer } from '../actions';
import { resolveGameRules } from '../rules';

function hero(x: number, y: number, extra: Partial<Player> = {}): Player {
  return {
    id: 'p1',
    position: { x, y },
    direction: 'down',
    speed: 1,
    alive: true,
    health: PLAYER_MAX_HEALTH,
    maxHealth: PLAYER_MAX_HEALTH,
    ...extra,
  };
}

function ghost(id: string, x: number, y: number) {
  return {
    id,
    type: 'ghost',
    difficulty: 'Facile' as const,
    position: { x, y },
    stats: { speed: 0.5, hp: 1, damage: 1 },
    abilities: [],
    alive: true,
  };
}

function createState(player: Player, enemies = [ghost('g1', 2, 1)]): GameState {
  return {
    map: createEmptyMap(5, 5),
    players: [player],
    enemies,
    bombs: [],
    explosions: [],
    status: 'playing',
  };
}

describe('constantes de temps', () => {
  it('fixe une invincibilité de 1500 ms et un pas de temps de 100 ms', () => {
    expect(INVINCIBILITY_MS).toBe(1500);
    expect(ADVANCE_TIME_MS).toBe(100);
  });
});

describe('advanceTime', () => {
  it("décrémente l'invincibilité sans descendre sous 0", () => {
    const state = createState(hero(0, 0, { invincibleMs: 250 }), []);

    const a = advanceTime(state, 100);
    expect(a.players[0].invincibleMs).toBe(150);
    const b = advanceTime(a, 1000);
    expect(b.players[0].invincibleMs).toBe(0);
    expect(advanceTime(b, 100)).toBe(b); // rien à faire : même état
  });

  it("renvoie le même état sans joueur invincible ou avec un dt invalide", () => {
    const state = createState(hero(0, 0), []);
    expect(advanceTime(state, 100)).toBe(state);
    const invincible = createState(hero(0, 0, { invincibleMs: 500 }), []);
    expect(advanceTime(invincible, 0)).toBe(invincible);
    expect(advanceTime(invincible, -5)).toBe(invincible);
    expect(advanceTime(invincible, Number.NaN)).toBe(invincible);
  });
});

describe('contact joueur / ennemi', () => {
  it('le joueur qui entre sur un ennemi perd 1 PV et devient invincible', () => {
    const next = movePlayer(createState(hero(1, 1)), 'p1', 'right');

    expect(next.players[0].position).toEqual({ x: 2, y: 1 });
    expect(next.players[0].health).toBe(2);
    expect(next.players[0].alive).toBe(true);
    expect(next.players[0].invincibleMs).toBe(INVINCIBILITY_MS);
    expect(next.players[0].touchingEnemyIds).toEqual(['g1']);
    expect(next.status).toBe('playing');
  });

  it("l'ennemi qui entre sur le joueur (moveEnemy) lui retire 1 PV", () => {
    const next = moveEnemy(createState(hero(1, 1)), 'g1', 'left');

    expect(next.enemies?.[0].position).toEqual({ x: 1, y: 1 });
    expect(next.players[0].health).toBe(2);
    expect(next.players[0].invincibleMs).toBe(INVINCIBILITY_MS);
  });

  it("rester l'un sur l'autre au-delà de l'invincibilité ne blesse plus", () => {
    let state = movePlayer(createState(hero(1, 1)), 'p1', 'right');
    for (let i = 0; i < 5; i += 1) {
      state = advanceTime(state, 1000);
      state = resolveGameRules(state);
    }

    expect(state.players[0].invincibleMs).toBe(0);
    expect(state.players[0].health).toBe(2);
  });

  it("se séparer puis retoucher après l'invincibilité retire 1 PV de plus", () => {
    let state = movePlayer(createState(hero(1, 1)), 'p1', 'right'); // contact 1
    state = movePlayer(state, 'p1', 'left'); // séparés
    expect(state.players[0].touchingEnemyIds ?? []).toEqual([]);
    state = advanceTime(state, INVINCIBILITY_MS);
    state = movePlayer(state, 'p1', 'right'); // contact 2

    expect(state.players[0].health).toBe(1);
  });

  it("retoucher pendant l'invincibilité ne blesse pas, et il faut se séparer à nouveau", () => {
    let state = movePlayer(createState(hero(1, 1)), 'p1', 'right');
    state = movePlayer(state, 'p1', 'left');
    state = advanceTime(state, 500);
    state = movePlayer(state, 'p1', 'right'); // encore invincible
    expect(state.players[0].health).toBe(2);
    expect(state.players[0].touchingEnemyIds).toEqual(['g1']);

    // Fin de l'invincibilité sans séparation : toujours pas de dégât.
    state = resolveGameRules(advanceTime(state, INVINCIBILITY_MS));
    expect(state.players[0].health).toBe(2);
  });

  it('un second ennemi différent compte, si le joueur n’est pas invincible', () => {
    // g1 sur la case du joueur (déjà touché), g2 arrive après l'invincibilité.
    let state = movePlayer(createState(hero(1, 1), [ghost('g1', 2, 1), ghost('g2', 3, 0)]), 'p1', 'right');
    expect(state.players[0].health).toBe(2);
    state = advanceTime(state, INVINCIBILITY_MS);
    state = moveEnemy(state, 'g2', 'left'); // (3,0) -> (2,0)
    state = moveEnemy(state, 'g2', 'down'); // bloqué : g1 occupe (2,1)
    expect(state.enemies?.[1].position).toEqual({ x: 2, y: 0 });

    // Un second ennemi ne peut pas superposer le premier : on place g2 à la
    // main sur la case (cas d'une arrivée simultanée).
    state = resolveGameRules({
      ...state,
      enemies: state.enemies!.map((e) => (e.id === 'g2' ? { ...e, position: { x: 2, y: 1 } } : e)),
    });
    expect(state.players[0].health).toBe(1);
    expect([...(state.players[0].touchingEnemyIds ?? [])].sort()).toEqual(['g1', 'g2']);
  });

  it('trois contacts séparés tuent le joueur : partie perdue en solo', () => {
    let state = createState(hero(1, 1));
    for (let i = 0; i < 3; i += 1) {
      state = movePlayer(state, 'p1', 'right');
      if (state.status !== 'playing') break;
      state = movePlayer(state, 'p1', 'left');
      state = advanceTime(state, INVINCIBILITY_MS);
    }

    expect(state.players[0].health).toBe(0);
    expect(state.players[0].alive).toBe(false);
    expect(state.status).toBe('lost');
  });

  it('un joueur sans PV meurt toujours au contact (compatibilité)', () => {
    const legacy: Player = { id: 'p1', position: { x: 1, y: 1 }, direction: 'down', speed: 1, alive: true };
    const next = movePlayer(createState(legacy), 'p1', 'right');

    expect(next.players[0].alive).toBe(false);
    expect(next.status).toBe('lost');
  });

  it('relancer les règles sans changement renvoie le même état', () => {
    const state = movePlayer(createState(hero(1, 1)), 'p1', 'right');
    expect(resolveGameRules(state)).toBe(state);
  });
});

describe('invincibilité et explosions', () => {
  it("un joueur invincible ne prend pas de dégât d'explosion", () => {
    const state = createState(hero(1, 1, { invincibleMs: 800 }), []);
    state.explosions = [{ id: 'e1', position: { x: 1, y: 2 }, range: 1 }];

    const next = resolveGameRules(state);

    expect(next.players[0].health).toBe(PLAYER_MAX_HEALTH);
  });

  it("un dégât d'explosion pose l'invincibilité", () => {
    const state = createState(hero(1, 1), []);
    state.explosions = [{ id: 'e1', position: { x: 1, y: 2 }, range: 1 }];

    const next = resolveGameRules(state);

    expect(next.players[0].health).toBe(2);
    expect(next.players[0].invincibleMs).toBe(INVINCIBILITY_MS);
  });

  it("une explosion qui vient de blesser protège d'un contact simultané", () => {
    const state = createState(hero(2, 1));
    state.explosions = [{ id: 'e1', position: { x: 2, y: 2 }, range: 1 }];

    const next = resolveGameRules(state);

    expect(next.players[0].health).toBe(2);
    expect(next.players[0].touchingEnemyIds).toEqual(['g1']);
  });
});
