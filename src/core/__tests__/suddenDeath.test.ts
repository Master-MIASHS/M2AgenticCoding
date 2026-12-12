import { describe, expect, it } from 'vitest';
import type { BotEntity } from '../../../types/BotStrategy';
import type { GameState } from '../../../types/GameState';
import { TileType } from '../../../types/Map';
import type { Player } from '../../../types/Player';
import { createEmptyMap } from '../../generation/grid';
import { DEFAULT_SUDDEN_DEATH, SUDDEN_DEATH_START_TICKS } from '../../objects/config';
import { createBoostItem } from '../../objects/items';
import { tick } from '../actions';
import { createInitialState } from '../state';
import { suddenDeathOrder } from '../suddenDeath';

const SD = { startTick: 3, stepTicks: 1, warningTicks: 2 };

function player(id: string, x: number, y: number, extra: Partial<Player> = {}): Player {
  return { id, position: { x, y }, direction: 'down', speed: 1, alive: true, ...extra };
}

function enemy(id: string, x: number, y: number): BotEntity {
  return {
    id,
    type: 'tracker',
    difficulty: 'Moyen',
    position: { x, y },
    stats: { speed: 1, hp: 3, damage: 1 },
    abilities: [],
    alive: true,
  };
}

/** Carte 5×5 tout en sol, deux joueurs loin du bord (partie qui ne se termine pas seule). */
function createState(players: Player[] = [player('p1', 2, 2), player('p2', 1, 2)]): GameState {
  return createInitialState(createEmptyMap(5, 5), players, [], { suddenDeath: SD });
}

function run(state: GameState, ticks: number): GameState {
  let next = state;
  for (let i = 0; i < ticks; i += 1) next = tick(next);
  return next;
}

describe('mort subite : configuration', () => {
  it('est inactive par défaut (createInitialState sans option)', () => {
    const state = createInitialState(createEmptyMap(5, 5), [player('p1', 2, 2)]);
    expect(state.suddenDeath).toBeUndefined();
    const later = run(state, 200);
    expect(later.dangerWarnings ?? []).toEqual([]);
    expect(later.map.tiles.flat().every((tile) => tile === TileType.FLOOR)).toBe(true);
  });

  it('démarre à 2 minutes par défaut (120 ticks de 1 s)', () => {
    expect(SUDDEN_DEATH_START_TICKS).toBe(120);
    expect(DEFAULT_SUDDEN_DEATH.startTick).toBe(SUDDEN_DEATH_START_TICKS);
    expect(DEFAULT_SUDDEN_DEATH.stepTicks).toBeGreaterThanOrEqual(1);
    expect(DEFAULT_SUDDEN_DEATH.warningTicks).toBeGreaterThanOrEqual(0);
  });
});

describe('mort subite : ordre des cases', () => {
  it('va anneau par anneau, sens horaire depuis le coin haut-gauche, jusqu’au centre', () => {
    const order = suddenDeathOrder(createEmptyMap(5, 5));
    expect(order).toHaveLength(25);
    expect(order.slice(0, 6)).toEqual([
      { x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }, { x: 3, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 1 },
    ]);
    expect(order.slice(16)).toEqual([
      { x: 1, y: 1 }, { x: 2, y: 1 }, { x: 3, y: 1 }, { x: 3, y: 2 },
      { x: 3, y: 3 }, { x: 2, y: 3 }, { x: 1, y: 3 }, { x: 1, y: 2 }, { x: 2, y: 2 },
    ]);
  });

  it('saute les murs indestructibles (le bord extérieur d’une vraie carte)', () => {
    const map = createEmptyMap(5, 5);
    for (let i = 0; i < 5; i += 1) {
      map.tiles[0][i] = TileType.WALL;
      map.tiles[4][i] = TileType.WALL;
      map.tiles[i][0] = TileType.WALL;
      map.tiles[i][4] = TileType.WALL;
    }
    expect(suddenDeathOrder(map)[0]).toEqual({ x: 1, y: 1 });
    expect(suddenDeathOrder(map)).toHaveLength(9);
  });

  it('est déterministe et couvre une carte rectangulaire', () => {
    const order = suddenDeathOrder(createEmptyMap(7, 4));
    expect(order).toEqual(suddenDeathOrder(createEmptyMap(7, 4)));
    expect(new Set(order.map((p) => `${p.x},${p.y}`)).size).toBe(28);
  });
});

describe('mort subite : avertissement puis mur', () => {
  it('ne fait rien avant startTick', () => {
    const state = run(createState(), SD.startTick - 1);
    expect(state.dangerWarnings ?? []).toEqual([]);
    expect(state.map.tiles.flat().every((tile) => tile === TileType.FLOOR)).toBe(true);
  });

  it('annonce une case par pas à partir de startTick', () => {
    const atStart = run(createState(), SD.startTick);
    expect(atStart.dangerWarnings).toEqual([{ x: 0, y: 0 }]);
    expect(atStart.map.tiles[0][0]).toBe(TileType.FLOOR);
    expect(tick(atStart).dangerWarnings).toEqual([{ x: 0, y: 0 }, { x: 1, y: 0 }]);
  });

  it('fait tomber le mur warningTicks après l’annonce', () => {
    const state = run(createState(), SD.startTick + SD.warningTicks);
    expect(state.map.tiles[0][0]).toBe(TileType.WALL);
    expect(state.map.tiles[0][1]).toBe(TileType.FLOOR);
    expect(state.dangerWarnings).toEqual([{ x: 1, y: 0 }, { x: 2, y: 0 }]);
  });

  it('respecte stepTicks > 1', () => {
    const base = createInitialState(createEmptyMap(5, 5), [player('p1', 2, 2), player('p2', 1, 2)], [], {
      suddenDeath: { startTick: 2, stepTicks: 3, warningTicks: 1 },
    });
    expect(run(base, 2).dangerWarnings).toEqual([{ x: 0, y: 0 }]);
    expect(run(base, 3).dangerWarnings).toEqual([]);
    expect(run(base, 3).map.tiles[0][0]).toBe(TileType.WALL);
    expect(run(base, 4).dangerWarnings).toEqual([]);
    expect(run(base, 5).dangerWarnings).toEqual([{ x: 1, y: 0 }]);
  });

  it('écrase une caisse (et son contenu caché)', () => {
    const state = createState();
    state.map.tiles[0][0] = TileType.WALL_DESTRUCTIBLE;
    state.crateContents = { '0,0': 'item' };
    const after = run(state, SD.startTick + SD.warningTicks);
    expect(after.map.tiles[0][0]).toBe(TileType.WALL);
    expect(after.crateContents).toEqual({});
  });
});

describe('mort subite : ce qui est sur la case', () => {
  it('tue un joueur sur la case, même avec des PV et invincible', () => {
    const state = createState([
      player('p1', 0, 0, { health: 3, maxHealth: 3, invincibleMs: 5000 }),
      player('p2', 2, 2),
      player('p3', 3, 3),
    ]);
    const after = run(state, SD.startTick + SD.warningTicks);
    const p1 = after.players.find((p) => p.id === 'p1')!;
    expect(p1.alive).toBe(false);
    expect(p1.deathCause).toBe('sudden-death');
    expect(after.players.find((p) => p.id === 'p2')!.alive).toBe(true);
    expect(after.status).toBe('playing');
  });

  it('tue un ennemi sur la case', () => {
    const state = createInitialState(
      createEmptyMap(5, 5),
      [player('p1', 2, 2)],
      [enemy('e1', 0, 0), enemy('e2', 3, 3)],
      { suddenDeath: SD },
    );
    const after = run(state, SD.startTick + SD.warningTicks);
    expect(after.enemies!.find((e) => e.id === 'e1')!.alive).toBe(false);
    expect(after.enemies!.find((e) => e.id === 'e2')!.alive).toBe(true);
  });

  it('retire une bombe (sans explosion) et un item de la case', () => {
    const state = createState();
    state.bombs = [{ id: 'b', ownerId: 'p1', position: { x: 0, y: 0 }, range: 1, timer: 99 }];
    state.items = [createBoostItem('it', { x: 0, y: 0 }, 'bomb_up')];
    const after = run(state, SD.startTick + SD.warningTicks);
    expect(after.bombs).toEqual([]);
    expect(after.items).toEqual([]);
    expect(after.explosions).toEqual([]);
    expect(after.removedItems).toEqual([{ id: 'it', position: { x: 0, y: 0 }, reason: 'expired' }]);
  });
});

describe('mort subite : le centre et la fin de manche', () => {
  it('un mur sur l’avant-dernier joueur fait gagner le dernier', () => {
    const after = run(createState([player('p1', 2, 2), player('p2', 1, 2)]), 200);
    expect(after.status).toBe('won');
    expect(after.players.find((p) => p.id === 'p1')!.alive).toBe(true);
    expect(after.players.find((p) => p.id === 'p2')!.deathCause).toBe('sudden-death');
  });

  it('ne ferme jamais la dernière case ; en solo sans ennemi, le survivant gagne (pas de partie infinie)', () => {
    const after = run(createState([player('p1', 2, 2)]), 200);
    const nonWalls = after.map.tiles.flat().filter((tile) => tile !== TileType.WALL);
    expect(nonWalls).toHaveLength(1);
    expect(after.map.tiles[2][2]).toBe(TileType.FLOOR);
    expect(after.dangerWarnings).toEqual([]);
    expect(after.status).toBe('won');
  });

  it('en solo, un ennemi resté au centre meurt écrasé à la fin de la spirale', () => {
    const state = createInitialState(
      createEmptyMap(5, 5),
      [player('p1', 2, 2, { health: 3, maxHealth: 3 })],
      [enemy('e1', 2, 2)],
      { suddenDeath: SD },
    );
    const after = run(state, 200);
    expect(after.enemies![0].alive).toBe(false);
    expect(after.status).toBe('won');
  });

  it('personne à l’abri : partie perdue', () => {
    expect(run(createState([player('p1', 0, 0)]), 200).status).toBe('lost');
  });
});
