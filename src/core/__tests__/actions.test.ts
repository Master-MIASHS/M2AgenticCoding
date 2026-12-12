import { describe, expect, it } from 'vitest';
import { createEmptyMap } from '../../generation/grid';
import { TileType } from '../../../types/Map';
import type { GameState } from '../../../types/GameState';
import { applyEffect, type Character } from '../../characters/characterModel';
import {
  BOMB_DEFAULT_DAMAGE,
  BOMB_DEFAULT_RANGE,
  BOMB_FUSION_TICKS,
  BOMB_MAX_PER_PLAYER,
} from '../../objects/config';
import { BOOST_EFFECTS } from '../../objects/items';
import { movePlayer, placeBomb, resolveExplosion, tick } from '../actions';

function createState(): GameState {
  return {
    map: createEmptyMap(3, 3),
    players: [
      {
        id: 'player-1',
        position: { x: 1, y: 1 },
        direction: 'down',
        speed: 1,
        alive: true,
      },
    ],
    bombs: [],
    explosions: [],
    status: 'playing',
  };
}

describe('movePlayer', () => {
  it('moves an alive player and updates its direction immutably', () => {
    const state = createState();

    const nextState = movePlayer(state, 'player-1', 'right');

    expect(nextState.players[0]).toMatchObject({
      position: { x: 2, y: 1 },
      direction: 'right',
    });
    expect(state.players[0].position).toEqual({ x: 1, y: 1 });
    expect(nextState).not.toBe(state);
  });

  it('does not move through walls or outside the map', () => {
    const state = createState();
    state.map.tiles[1][2] = TileType.WALL;
    const edgeState = createState();
    edgeState.players[0].position = { x: 0, y: 0 };

    const blockedByWall = movePlayer(state, 'player-1', 'right');
    const blockedByBounds = movePlayer(edgeState, 'player-1', 'up');

    expect(blockedByWall).toBe(state);
    expect(blockedByBounds).toBe(edgeState);
  });

  it('ignores unknown or dead players', () => {
    const state = createState();
    state.players[0].alive = false;

    expect(movePlayer(state, 'player-1', 'right')).toBe(state);
    expect(movePlayer(state, 'missing-player', 'right')).toBe(state);
  });
});

describe('resolveExplosion', () => {
  it('destroys soft walls in the blast and stops at hard walls', () => {
    const state: GameState = {
      map: createEmptyMap(5, 5),
      players: [],
      bombs: [{ id: 'b1', ownerId: 'player-1', position: { x: 2, y: 2 }, range: 2, timer: 0 }],
      explosions: [],
      status: 'playing',
    };
    state.map.tiles[2][3] = TileType.WALL_DESTRUCTIBLE; // (x: 3, y: 2), juste à droite de la bombe
    state.map.tiles[2][4] = TileType.FLOOR; // (x: 4, y: 2), derrière le mur mou
    state.map.tiles[2][1] = TileType.WALL; // (x: 1, y: 2), mur dur de l'autre côté

    const next = resolveExplosion(state, 'b1');

    expect(next.map.tiles[2][3]).toBe(TileType.FLOOR); // mur mou détruit
    // Le mur mou arrête le souffle : la case juste derrière n'est pas touchée.
    expect(next.explosions[0].cells).not.toContainEqual({ x: 4, y: 2 });
    expect(next.map.tiles[2][1]).toBe(TileType.WALL); // mur dur intact
    expect(next.bombs).toHaveLength(0);
    expect(next.explosions).toHaveLength(1);
    expect(next.explosions[0].cells).toContainEqual({ x: 2, y: 2 }); // origine incluse
  });

  it('detonates another bomb caught in the blast as part of the same chain', () => {
    const state = createState();
    state.bombs = [
      { id: 'b1', ownerId: 'player-1', position: { x: 1, y: 1 }, range: 2, timer: 0 },
      { id: 'b2', ownerId: 'player-1', position: { x: 2, y: 1 }, range: 1, timer: 3 },
    ];

    const next = resolveExplosion(state, 'b1');

    expect(next.bombs).toHaveLength(0);
    expect(next.explosions.map((explosion) => explosion.id)).toEqual(
      expect.arrayContaining(['exp-b1', 'exp-b2']),
    );
  });

  it('does nothing if the bomb does not exist', () => {
    const state = createState();

    expect(resolveExplosion(state, 'unknown')).toBe(state);
  });

  it('records the bomb owner on the produced explosion', () => {
    const state = createState();
    state.bombs = [{ id: 'b1', ownerId: 'player-1', position: { x: 1, y: 1 }, range: 1, timer: 0 }];

    const next = resolveExplosion(state, 'b1');

    expect(next.explosions[0].ownerId).toBe('player-1');
  });

  it('drops items when a destructible wall is destroyed (35% chance per wall)', () => {
    const state = createState();
    // Place un mur destructible dans la zone d'explosion de la bombe.
    state.map.tiles[1][2] = TileType.WALL_DESTRUCTIBLE;
    state.bombs = [
      { id: 'b1', ownerId: 'player-1', position: { x: 1, y: 1 }, range: 2, timer: 0 },
    ];

    // On teste sur plusieurs ticks pour vérifier que l'item apparaît
    // éventuellement (35% de chance par mur). Sur 20 essais, la probabilité
    // de ne jamais tomber est (0.65)^20 ≈ 0.002, donc quasi sûr.
    let itemDropped = false;
    for (let i = 0; i < 20 && !itemDropped; i++) {
      const freshState = createState();
      freshState.map.tiles[1][2] = TileType.WALL_DESTRUCTIBLE;
      freshState.bombs = [
        { id: 'b1', ownerId: 'player-1', position: { x: 1, y: 1 }, range: 2, timer: 0 },
      ];
      freshState.tick = i; // seed différente par essai
      const next = resolveExplosion(freshState, 'b1');
      // Le mur doit être détruit
      expect(next.map.tiles[1][2]).toBe(TileType.FLOOR);
      if (next.items && next.items.length > 0) {
        itemDropped = true;
        expect(next.items[0].position).toEqual({ x: 2, y: 1 });
        expect(['boost', 'heart']).toContain(next.items[0].itemType);
      }
    }
    expect(itemDropped).toBe(true);
  });

  it('produces at most one item per wall even when hit by multiple explosions', () => {
    // Deux bombes dont les zones se chevauchent sur un même mur destructible :
    // le mur doit être traité une seule fois pour la génération d'items.
    const state: GameState = {
      map: createEmptyMap(5, 5),
      players: [],
      bombs: [
        { id: 'b1', ownerId: 'player-1', position: { x: 1, y: 2 }, range: 2, timer: 0 },
        { id: 'b2', ownerId: 'player-1', position: { x: 3, y: 2 }, range: 2, timer: 0 },
      ],
      explosions: [],
      status: 'playing',
    };
    // Mur destructible à (x:2, y:2) : touché par b1 (range 2 → x 0..3) et b2 (range 2 → x 1..5).
    state.map.tiles[2][2] = TileType.WALL_DESTRUCTIBLE;

    // Sur plusieurs seeds, si un item tombe sur cette case, il ne doit jamais y en avoir 2.
    let dropSeen = false;
    for (let i = 0; i < 30 && !dropSeen; i++) {
      const fresh = { ...state, tick: i };
      // Recréer les bombes (resolveExplosion les consomme).
      fresh.bombs = [
        { id: 'b1', ownerId: 'player-1', position: { x: 1, y: 2 }, range: 2, timer: 0 },
        { id: 'b2', ownerId: 'player-1', position: { x: 3, y: 2 }, range: 2, timer: 0 },
      ];
      const next = tick(fresh);
      const onWall = (next.items ?? []).filter((item) => item.position.x === 2 && item.position.y === 2);
      expect(onWall.length).toBeLessThanOrEqual(1);
      if (onWall.length === 1) {
        dropSeen = true;
      }
    }
  });

  it('preserves existing items in GameState.items when new items are dropped', () => {
    const state: GameState = {
      map: createEmptyMap(5, 5),
      players: [],
      bombs: [
        { id: 'b1', ownerId: 'player-1', position: { x: 2, y: 2 }, range: 2, timer: 0 },
      ],
      explosions: [],
      status: 'playing',
      items: [
        { id: 'existing-1', position: { x: 0, y: 0 }, itemType: 'heart', effect: { stat: 'health', value: 1 } },
      ],
    };
    state.map.tiles[2][3] = TileType.WALL_DESTRUCTIBLE;

    const next = resolveExplosion(state, 'b1');

    // L'item existant est toujours là.
    expect(next.items).toBeDefined();
    expect(next.items!.some((item) => item.id === 'existing-1')).toBe(true);
    // Aucun doublon de l'item existant.
    const existingCount = next.items!.filter((item) => item.id === 'existing-1').length;
    expect(existingCount).toBe(1);
  });

  it('does not duplicate an item position when the same wall is in the hit list twice', () => {
    // Simule directement le scénario de dédoublonnage : un mur touché
    // par deux zones d'explosion simultanées ne produit qu'un seul item.
    const state: GameState = {
      map: createEmptyMap(5, 5),
      players: [],
      bombs: [
        { id: 'b1', ownerId: 'player-1', position: { x: 1, y: 2 }, range: 2, timer: 0 },
        { id: 'b2', ownerId: 'player-1', position: { x: 3, y: 2 }, range: 2, timer: 0 },
      ],
      explosions: [],
      status: 'playing',
    };
    state.map.tiles[2][2] = TileType.WALL_DESTRUCTIBLE;

    // On force le tirage à toujours réussir en utilisant un seed connue
    // qui fait tomber un item (on vérifie sur plusieurs seeds).
    let maxItemsOnWall = 0;
    for (let i = 0; i < 30; i++) {
      const fresh = { ...state, tick: i };
      fresh.bombs = [
        { id: 'b1', ownerId: 'player-1', position: { x: 1, y: 2 }, range: 2, timer: 0 },
        { id: 'b2', ownerId: 'player-1', position: { x: 3, y: 2 }, range: 2, timer: 0 },
      ];
      const next = tick(fresh);
      const onWall = (next.items ?? []).filter((item) => item.position.x === 2 && item.position.y === 2);
      maxItemsOnWall = Math.max(maxItemsOnWall, onWall.length);
    }
    expect(maxItemsOnWall).toBeLessThanOrEqual(1);
  });
});

describe('tick with chain reactions', () => {
  it('resolves a chain reaction between two bombs within the same tick', () => {
    const state = createState();
    state.bombs = [
      { id: 'b1', ownerId: 'player-1', position: { x: 1, y: 1 }, range: 1, timer: 0 },
      { id: 'b2', ownerId: 'player-1', position: { x: 2, y: 1 }, range: 1, timer: 5 },
    ];

    const next = tick(state);

    expect(next.bombs).toHaveLength(0);
    expect(next.explosions).toHaveLength(2);
  });

  it('places then detonates a bomb through placeBomb and tick', () => {
    const withBomb = placeBomb(createState(), 'player-1');
    expect(withBomb.bombs).toHaveLength(1);

    let next = withBomb;
    for (let i = 0; i < 3; i += 1) {
      next = tick(next);
    }

    expect(next.bombs).toHaveLength(0);
    expect(next.explosions).toHaveLength(1);
  });

  it('advances the tick counter from an undefined or existing value', () => {
    const fromUndefined = tick(createState());
    expect(fromUndefined.tick).toBe(1);

    const fromExisting = tick({ ...createState(), tick: 4 });
    expect(fromExisting.tick).toBe(5);
  });
});

describe('tick — timers de capacités des joueurs (wall-pass, discussion #6)', () => {
  function stateWithWallPass(ticksLeft: number): GameState {
    const state = createState();
    state.players[0].abilities = { canPassDestructible: true };
    state.players[0].abilityTimers = { canPassDestructible: ticksLeft };
    return state;
  }

  it("décrémente le timer d'un tick par tick, la capacité reste active", () => {
    const afterOne = tick(stateWithWallPass(3));
    expect(afterOne.players[0].abilityTimers).toEqual({ canPassDestructible: 2 });
    expect(afterOne.players[0].abilities?.canPassDestructible).toBe(true);

    const afterTwo = tick(afterOne);
    expect(afterTwo.players[0].abilityTimers).toEqual({ canPassDestructible: 1 });
    expect(afterTwo.players[0].abilities?.canPassDestructible).toBe(true);
  });

  it('retire la capacité quand le timer atteint 0 : flag à false, clé de timer absente', () => {
    const next = tick(stateWithWallPass(1));
    expect(next.players[0].abilities).toEqual({ canPassDestructible: false });
    expect(next.players[0].abilityTimers).toBeUndefined();
  });

  it('fait expirer plusieurs capacités indépendamment', () => {
    const state = createState();
    state.players[0].abilities = { canPassDestructible: true, canKickBombs: true };
    state.players[0].abilityTimers = { canPassDestructible: 1, canKickBombs: 3 };

    const next = tick(state);

    expect(next.players[0].abilities).toEqual({ canPassDestructible: false, canKickBombs: true });
    expect(next.players[0].abilityTimers).toEqual({ canKickBombs: 2 });
  });

  it('ne touche pas les ennemis : leurs capacités (enemyConfig) sont permanentes', () => {
    const state = stateWithWallPass(1);
    state.enemies = [
      {
        id: 'ghost-1',
        type: 'ghost',
        difficulty: 'Facile',
        position: { x: 3, y: 3 },
        stats: { speed: 0.5, hp: 1, damage: 1 },
        abilities: ['can_pass_through_destructible_wall'],
        alive: true,
      },
    ];

    const next = tick(state);

    // La capacité du joueur expire, l'ennemi est retourné tel quel.
    expect(next.players[0].abilities?.canPassDestructible).toBe(false);
    expect(next.enemies).toBe(state.enemies);
    expect(next.enemies?.[0].abilities).toEqual(['can_pass_through_destructible_wall']);
  });

  it("ne mute pas l'état reçu", () => {
    const state = stateWithWallPass(2);
    tick(state);
    expect(state.players[0].abilityTimers).toEqual({ canPassDestructible: 2 });
    expect(state.players[0].abilities).toEqual({ canPassDestructible: true });
  });

  it('re-ramassage : réappliquer le boost wall_pass remet le timer à la durée pleine', () => {
    let state = stateWithWallPass(10);
    // 7 ticks passés : il reste 3 ticks de boost.
    for (let i = 0; i < 7; i += 1) {
      state = tick(state);
    }
    expect(state.players[0].abilityTimers).toEqual({ canPassDestructible: 3 });

    // Ramassage : l'effet du catalogue est réappliqué via applyEffect.
    const reboosted = applyEffect(state.players[0] as Character, BOOST_EFFECTS.wall_pass);
    state = {
      ...state,
      players: state.players.map((p) => (p.id === reboosted.id ? reboosted : p)),
    };
    expect(state.players[0].abilityTimers).toEqual({
      canPassDestructible: BOOST_EFFECTS.wall_pass.duration,
    });

    // 9 ticks plus tard le boost est toujours actif : s'il n'avait pas été
    // rafraîchi, il aurait expiré au 3e tick.
    for (let i = 0; i < 9; i += 1) {
      state = tick(state);
    }
    expect(state.players[0].abilityTimers).toEqual({ canPassDestructible: 1 });
    expect(state.players[0].abilities?.canPassDestructible).toBe(true);
  });
});

describe('placeBomb : stats de bombe du joueur', () => {
  it('prend les valeurs de objects/config quand le joueur n’a pas de stats', () => {
    const state = placeBomb(createState(), 'player-1');

    expect(state.bombs).toHaveLength(1);
    expect(state.bombs[0].range).toBe(BOMB_DEFAULT_RANGE);
    expect(state.bombs[0].timer).toBe(BOMB_FUSION_TICKS);
    expect(state.bombs[0].damage).toBe(BOMB_DEFAULT_DAMAGE);
    expect(state.bombs[0].ownerId).toBe('player-1');
  });

  it('refuse de poser sur une case qui contient déjà une bombe (#202)', () => {
    const withBomb = placeBomb(createState(), 'player-1');

    expect(placeBomb(withBomb, 'player-1')).toBe(withBomb);
  });

  it('une bombe déjà posée garde sa portée quand le joueur gagne un boost ensuite', () => {
    const placed = placeBomb(createState(), 'player-1');
    placed.players[0] = { ...placed.players[0], bombRange: BOMB_DEFAULT_RANGE + 1 };

    expect(placed.bombs[0].range).toBe(BOMB_DEFAULT_RANGE);
  });

  it('deux joueurs posent indépendamment, chacun limité par sa propre capacité (#202)', () => {
    const state = createState();
    state.map = createEmptyMap(5, 5);
    state.players.push({
      id: 'player-2',
      position: { x: 3, y: 3 },
      direction: 'up',
      speed: 1,
      alive: true,
      bombCapacity: 2,
    });

    // Chacun pose sa première bombe, quelle que soit celle de l'autre.
    const both = placeBomb(placeBomb(state, 'player-1'), 'player-2');
    expect(both.bombs.map((b) => b.ownerId)).toEqual(['player-1', 'player-2']);

    // player-1 (capacité 1) est au plafond, même si player-2 ne l'est pas.
    const p1Moved = movePlayer(both, 'player-1', 'left');
    expect(placeBomb(p1Moved, 'player-1')).toBe(p1Moved);

    // player-2 (capacité 2) en pose une deuxième, pas une troisième.
    const p2Second = placeBomb(movePlayer(p1Moved, 'player-2', 'right'), 'player-2');
    expect(p2Second.bombs.filter((b) => b.ownerId === 'player-2')).toHaveLength(2);
    const p2Moved = movePlayer(p2Second, 'player-2', 'up');
    expect(placeBomb(p2Moved, 'player-2')).toBe(p2Moved);
    expect(p2Moved.bombs).toHaveLength(3);
  });

  it('utilise la portée du joueur (boost range_up)', () => {
    const state = createState();
    state.players[0].bombRange = BOMB_DEFAULT_RANGE + 2;

    expect(placeBomb(state, 'player-1').bombs[0].range).toBe(BOMB_DEFAULT_RANGE + 2);
  });

  it('refuse une bombe de plus que BOMB_MAX_PER_PLAYER sans stat de capacité', () => {
    const first = placeBomb(createState(), 'player-1');
    const moved = movePlayer(first, 'player-1', 'right');

    expect(BOMB_MAX_PER_PLAYER).toBe(1); // le test suppose la valeur actuelle
    expect(placeBomb(moved, 'player-1')).toBe(moved);
  });

  it('autorise une bombe de plus par boost bomb_up', () => {
    const state = createState();
    state.players[0].bombCapacity = 2;

    const first = placeBomb(state, 'player-1');
    const moved = movePlayer(first, 'player-1', 'right');
    const second = placeBomb(moved, 'player-1');
    const third = placeBomb(movePlayer(second, 'player-1', 'up'), 'player-1');

    expect(second.bombs).toHaveLength(2);
    expect(third.bombs).toHaveLength(2);
  });

  it('ne compte que les bombes du joueur dans sa limite', () => {
    const state = createState();
    state.bombs = [{ id: 'other', ownerId: 'player-2', position: { x: 0, y: 0 }, range: 1, timer: 3 }];

    expect(placeBomb(state, 'player-1').bombs).toHaveLength(2);
  });
});
