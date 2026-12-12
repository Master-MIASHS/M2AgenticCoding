import { describe, expect, it } from 'vitest';
import type { GameState } from '../../../types/GameState';
import { TileType } from '../../../types/Map';
import type { Character } from '../../characters/characterModel';
import { createEmptyMap } from '../../generation/grid';
import { BOMB_DEFAULT_RANGE, BOMB_MAX_PER_PLAYER, PLAYER_MAX_HEALTH } from '../../objects/config';
import { createBoostItem, createHeartItem } from '../../objects/items';
import { movePlayer } from '../actions';

function createState(): GameState {
  return {
    map: createEmptyMap(5, 5),
    players: [
      { id: 'p1', position: { x: 1, y: 1 }, direction: 'down', speed: 1, alive: true },
      { id: 'p2', position: { x: 4, y: 4 }, direction: 'down', speed: 1, alive: true },
    ],
    bombs: [],
    explosions: [],
    items: [],
    status: 'playing',
  };
}

const player = (state: GameState, id: string) => state.players.find((p) => p.id === id) as Character;

describe('movePlayer : ramassage des items', () => {
  it('ramasse l’item de la case d’arrivée, applique son effet et le retire', () => {
    const state = createState();
    state.items = [createBoostItem('i1', { x: 2, y: 1 }, 'range_up')];

    const next = movePlayer(state, 'p1', 'right');

    expect(next.items).toEqual([]);
    expect(player(next, 'p1').bombRange).toBe(BOMB_DEFAULT_RANGE + 1);
    expect(player(next, 'p1').position).toEqual({ x: 2, y: 1 });
  });

  it('part des valeurs par défaut : un boost augmente toujours la stat', () => {
    const state = createState();
    state.items = [createBoostItem('i1', { x: 2, y: 1 }, 'bomb_up')];

    const next = movePlayer(state, 'p1', 'right');

    expect(player(next, 'p1').bombCapacity).toBe(BOMB_MAX_PER_PLAYER + 1);
  });

  it('cumule les boosts à partir des stats déjà gagnées', () => {
    const state = createState();
    state.players[0] = { ...state.players[0], bombRange: 5 };
    state.items = [createBoostItem('i1', { x: 2, y: 1 }, 'range_up')];

    const next = movePlayer(state, 'p1', 'right');

    expect(player(next, 'p1').bombRange).toBe(6);
  });

  it('ne touche ni aux autres joueurs ni aux items des autres cases', () => {
    const state = createState();
    const other = createBoostItem('i2', { x: 0, y: 0 }, 'bomb_up');
    state.items = [createBoostItem('i1', { x: 2, y: 1 }, 'range_up'), other];

    const next = movePlayer(state, 'p1', 'right');

    expect(next.items).toEqual([other]);
    expect(next.players[1]).toBe(state.players[1]);
  });

  it('ne ramasse rien quand le déplacement est refusé', () => {
    const state = createState();
    state.map.tiles[1][2] = TileType.WALL;
    state.items = [createBoostItem('i1', { x: 2, y: 1 }, 'range_up')];

    expect(movePlayer(state, 'p1', 'right')).toBe(state);
  });

  it('laisse le joueur tel quel quand la case d’arrivée est vide', () => {
    const state = createState();
    state.items = [createBoostItem('i1', { x: 4, y: 0 }, 'range_up')];

    const next = movePlayer(state, 'p1', 'right');

    expect(next.items).toEqual(state.items);
    expect(player(next, 'p1').health).toBeUndefined();
  });

  it('garde les points de vie existants quand un cœur est ramassé', () => {
    const state = createState();
    state.players[0] = { ...state.players[0], health: 2, maxHealth: 3 };
    state.items = [createHeartItem('i1', { x: 2, y: 1 }, 1)];

    const next = movePlayer(state, 'p1', 'right');

    expect(player(next, 'p1').health).toBe(3);
  });

  it('ne modifie pas l’état d’origine', () => {
    const state = createState();
    state.items = [createBoostItem('i1', { x: 2, y: 1 }, 'speed_up')];
    const before = JSON.parse(JSON.stringify(state));

    movePlayer(state, 'p1', 'right');

    expect(state).toEqual(before);
  });

  it('fonctionne sans liste d’items', () => {
    const state = createState();
    delete state.items;

    expect(movePlayer(state, 'p1', 'right').players[0].position).toEqual({ x: 2, y: 1 });
  });
});

describe('movePlayer : ramassage sans stats de départ (défauts de la config)', () => {
  const pickUp = (state: GameState) => player(movePlayer(state, 'p1', 'right'), 'p1');

  it('range_up donne une portée de 4 (3 par défaut + 1), jamais 1', () => {
    const state = createState();
    state.items = [createBoostItem('i1', { x: 2, y: 1 }, 'range_up')];

    expect(BOMB_DEFAULT_RANGE).toBe(3);
    expect(pickUp(state).bombRange).toBe(4);
  });

  it('bomb_up donne une capacité de 2 (1 par défaut + 1)', () => {
    const state = createState();
    state.items = [createBoostItem('i1', { x: 2, y: 1 }, 'bomb_up')];

    expect(BOMB_MAX_PER_PLAYER).toBe(1);
    expect(pickUp(state).bombCapacity).toBe(2);
  });

  it('un boost ne remplit que la stat qu’il modifie (ni PV, ni autre stat)', () => {
    const state = createState();
    state.items = [createBoostItem('i1', { x: 2, y: 1 }, 'range_up')];

    const p1 = pickUp(state);

    expect(p1.health).toBeUndefined();
    expect(p1.maxHealth).toBeUndefined();
    expect(p1.bombCapacity).toBeUndefined();
  });

  it('un bouclier n’ajoute pas de PV au joueur', () => {
    const state = createState();
    state.items = [createBoostItem('i1', { x: 2, y: 1 }, 'shield')];

    const p1 = pickUp(state);

    expect(p1.shield).toBeGreaterThan(0);
    expect(p1.health).toBeUndefined();
    expect(p1.maxHealth).toBeUndefined();
  });

  it('un cœur ramassé par un joueur sans stats le laisse à 3/3', () => {
    const state = createState();
    state.items = [createHeartItem('i1', { x: 2, y: 1 }, 1)];

    const p1 = pickUp(state);

    expect(PLAYER_MAX_HEALTH).toBe(3);
    expect(p1.health).toBe(3);
    expect(p1.maxHealth).toBe(3);
    expect(p1.bombRange).toBeUndefined();
  });

  it('health 2 sans maxHealth + cœur : soigne à 3, ne fait jamais baisser les PV', () => {
    const state = createState();
    state.players[0] = { ...state.players[0], health: 2 };
    state.items = [createHeartItem('i1', { x: 2, y: 1 }, 1)];

    const p1 = pickUp(state);

    expect(p1.health).toBe(3);
    expect(p1.maxHealth).toBe(3);
  });

  it('un cœur à 3/3 laisse le joueur à 3', () => {
    const state = createState();
    state.players[0] = { ...state.players[0], health: 3, maxHealth: 3 };
    state.items = [createHeartItem('i1', { x: 2, y: 1 }, 2)];

    expect(pickUp(state).health).toBe(3);
  });

  it('un cœur ne fait pas baisser des PV déjà au-dessus du plafond par défaut', () => {
    const state = createState();
    state.players[0] = { ...state.players[0], health: 5 };
    state.items = [createHeartItem('i1', { x: 2, y: 1 }, 1)];

    expect(pickUp(state).health).toBe(5);
  });
});
