import { describe, expect, it } from 'vitest';
import { createEmptyMap } from '../../generation/grid';
import { TileType } from '../../../types/Map';
import type { GameState } from '../../../types/GameState';
import { moveEnemy, movePlayer, tick } from '../actions';
import { canMoveTo, isHitByExplosion, resolveGameRules } from '../rules';

function createState(): GameState {
  return {
    map: createEmptyMap(5, 5),
    players: [
      { id: 'p1', position: { x: 1, y: 1 }, direction: 'right', speed: 1, alive: true },
      { id: 'p2', position: { x: 3, y: 3 }, direction: 'left', speed: 1, alive: true },
    ],
    bombs: [],
    explosions: [],
    status: 'playing',
  };
}

describe('collisions', () => {
  it('blocks walls, living players and map boundaries, but not bombs for a player', () => {
    const state = createState();
    state.map.tiles[1][2] = TileType.WALL;
    state.map.tiles[2][1] = TileType.WALL_DESTRUCTIBLE;
    state.bombs = [{ id: 'b1', ownerId: 'p1', position: { x: 0, y: 1 }, range: 2, timer: 2 }];

    expect(canMoveTo(state, 'p1', { x: 2, y: 1 })).toBe(false);
    expect(canMoveTo(state, 'p1', { x: 1, y: 2 })).toBe(false);
    // Décision de jeu actée : un joueur traverse toutes les bombes.
    expect(canMoveTo(state, 'p1', { x: 0, y: 1 })).toBe(true);
    expect(canMoveTo(state, 'p1', { x: 3, y: 3 })).toBe(false);
    expect(canMoveTo(state, 'p1', { x: -1, y: 1 })).toBe(false);
    expect(canMoveTo(state, 'p1', { x: 1, y: 0 })).toBe(true);
  });

  it('respects blockedByPlayers/blockedByEnemies options (#232)', () => {
    const state = createState();
    state.enemies = [
      { id: 'ghost-1', type: 'ghost', difficulty: 'Facile', position: { x: 0, y: 1 }, stats: { speed: 0.5, hp: 1, damage: 1 }, abilities: [], alive: true },
    ];

    // Un ennemi (blockedByPlayers: false) peut entrer sur la case d'un joueur vivant.
    expect(canMoveTo(state, 'ghost-1', { x: 3, y: 3 }, { blockedByPlayers: false })).toBe(true);
    // ... mais pas sur celle d'un autre ennemi vivant (blockedByEnemies: true).
    expect(canMoveTo(state, 'ghost-2', { x: 0, y: 1 }, { blockedByEnemies: true })).toBe(false);
    // Les valeurs par défaut reproduisent le comportement historique de movePlayer.
    expect(canMoveTo(state, 'p1', { x: 3, y: 3 })).toBe(false);
    expect(canMoveTo(state, 'p1', { x: 0, y: 1 })).toBe(true);
  });

  it('lets a player leave its own bomb and walk back onto it', () => {
    const state = createState();
    state.bombs = [{ id: 'b1', ownerId: 'p1', position: { x: 1, y: 1 }, range: 2, timer: 2 }];

    const outside = movePlayer(state, 'p1', 'right');
    expect(outside.players[0].position).toEqual({ x: 2, y: 1 });
    const back = movePlayer(outside, 'p1', 'left');
    expect(back.players[0].position).toEqual({ x: 1, y: 1 });
  });

  it("lets a player walk onto another player's bomb", () => {
    const state = createState();
    state.bombs = [{ id: 'b2', ownerId: 'p2', position: { x: 2, y: 1 }, range: 2, timer: 2 }];

    const next = movePlayer(state, 'p1', 'right');
    expect(next.players[0].position).toEqual({ x: 2, y: 1 });
  });

  it('blocks an enemy on any bomb', () => {
    const state = createState();
    state.enemies = [
      { id: 'tracker-1', type: 'tracker', difficulty: 'Moyen', position: { x: 0, y: 0 }, stats: { speed: 1, hp: 1, damage: 1 }, abilities: [], alive: true },
    ];
    state.bombs = [{ id: 'b1', ownerId: 'p1', position: { x: 1, y: 0 }, range: 2, timer: 2 }];

    expect(canMoveTo(state, 'tracker-1', { x: 1, y: 0 }, { blockedByPlayers: false, blockedByEnemies: true })).toBe(false);
    expect(moveEnemy(state, 'tracker-1', 'right')).toBe(state);
  });

  it('lets a living enemy with can_pass_through_destructible_wall enter a crate, not one without', () => {
    const state = createState();
    state.map.tiles[0][1] = TileType.WALL_DESTRUCTIBLE;
    state.map.tiles[1][0] = TileType.WALL;
    const base = { difficulty: 'Facile' as const, stats: { speed: 1, hp: 1, damage: 1 }, alive: true };
    state.enemies = [
      { ...base, id: 'ghost-1', type: 'ghost', position: { x: 0, y: 0 }, abilities: ['can_pass_through_destructible_wall'] },
      { ...base, id: 'tracker-1', type: 'tracker', position: { x: 2, y: 0 }, abilities: [] },
    ];

    const ghostMoved = moveEnemy(state, 'ghost-1', 'right');
    expect(ghostMoved.enemies?.[0].position).toEqual({ x: 1, y: 0 });
    // Le mur n'est pas détruit, il est traversé.
    expect(ghostMoved.map.tiles[0][1]).toBe(TileType.WALL_DESTRUCTIBLE);
    // Un mur solide reste infranchissable, même pour le Ghost.
    expect(moveEnemy(state, 'ghost-1', 'down')).toBe(state);
    // Sans la capacité, la caisse bloque.
    expect(moveEnemy(state, 'tracker-1', 'left')).toBe(state);
  });

  it('does not grant the crossing to a dead enemy', () => {
    const state = createState();
    state.map.tiles[0][1] = TileType.WALL_DESTRUCTIBLE;
    state.enemies = [
      { id: 'ghost-1', type: 'ghost', difficulty: 'Facile', position: { x: 0, y: 0 }, stats: { speed: 1, hp: 1, damage: 1 }, abilities: ['can_pass_through_destructible_wall'], alive: false },
    ];

    expect(canMoveTo(state, 'ghost-1', { x: 1, y: 0 }, { blockedByPlayers: false, blockedByEnemies: true })).toBe(false);
  });

  it('stops explosion damage at walls and outside the cross', () => {
    const map = createEmptyMap(5, 5);
    map.tiles[2][2] = TileType.WALL;
    map.tiles[1][1] = TileType.WALL_DESTRUCTIBLE;
    const explosion = { id: 'e1', position: { x: 1, y: 2 }, range: 3 };

    expect(isHitByExplosion(map, explosion, { x: 1, y: 2 })).toBe(true);
    expect(isHitByExplosion(map, explosion, { x: 0, y: 2 })).toBe(true);
    expect(isHitByExplosion(map, explosion, { x: 3, y: 2 })).toBe(false);
    expect(isHitByExplosion(map, explosion, { x: 1, y: 0 })).toBe(false);
    expect(isHitByExplosion(map, explosion, { x: 2, y: 3 })).toBe(false);
  });
});

describe('victory and defeat', () => {
  it('marks the last survivor as the winner after a bomb explodes', () => {
    const state = createState();
    state.bombs = [{ id: 'b1', ownerId: 'p2', position: { x: 1, y: 2 }, range: 1, timer: 0 }];

    const next = tick(state);
    expect(next.players.map((player) => player.alive)).toEqual([false, true]);
    expect(next.status).toBe('won');
    expect(state.players[0].alive).toBe(true);
    expect(state.status).toBe('playing');
  });

  it('marks a round lost when nobody survives, including a solo game', () => {
    const state = createState();
    state.explosions = [
      { id: 'e1', position: { x: 1, y: 1 }, range: 1 },
      { id: 'e2', position: { x: 3, y: 3 }, range: 1 },
    ];
    const next = resolveGameRules(state);
    expect(next.players.every((player) => !player.alive)).toBe(true);
    expect(next.status).toBe('lost');

    const solo = createState();
    solo.players = [solo.players[0]];
    expect(resolveGameRules({ ...solo, explosions: state.explosions }).status).toBe('lost');
  });

  it('keeps a solo game running while its player is alive', () => {
    const state = createState();
    state.players = [state.players[0]];
    expect(resolveGameRules(state)).toBe(state);
  });
});

function ghostAt(x: number, y: number, alive = true) {
  return {
    id: 'ghost-1',
    type: 'ghost',
    difficulty: 'Facile' as const,
    position: { x, y },
    stats: { speed: 0.5, hp: 1, damage: 1 },
    abilities: ['can_pass_through_destructible_wall' as const],
    alive,
  };
}

describe('enemies (#199)', () => {
  it('kills a player touched by a living enemy', () => {
    const state = createState();
    state.players = [state.players[0]];
    state.enemies = [ghostAt(1, 1)];

    const next = resolveGameRules(state);

    expect(next.players[0].alive).toBe(false);
    expect(next.status).toBe('lost');
  });

  it('does not kill a player touched by a dead enemy', () => {
    const state = createState();
    state.players = [state.players[0]];
    // Un deuxième ennemi encore vivant, ailleurs, empêche la victoire
    // solo de se déclencher ici et garde le test isolé sur le contact.
    state.enemies = [ghostAt(1, 1, false), ghostAt(4, 4)];

    expect(resolveGameRules(state)).toBe(state);
  });

  it('wins a solo game once every loaded enemy is dead', () => {
    const state = createState();
    state.players = [state.players[0]];
    state.enemies = [ghostAt(4, 4, false), ghostAt(4, 3, false)];

    expect(resolveGameRules(state).status).toBe('won');
  });

  it('kills a living enemy hit by an explosion and wins the solo game', () => {
    const state = createState();
    state.players = [state.players[0]]; // p1 reste à (1, 1), hors du souffle
    state.enemies = [ghostAt(1, 2)];
    state.explosions = [{ id: 'e1', position: { x: 1, y: 3 }, range: 1 }];

    const next = resolveGameRules(state);

    expect(next.enemies?.[0].alive).toBe(false);
    expect(next.players[0].alive).toBe(true);
    expect(next.status).toBe('won');
  });

  it('kills only the enemy hit by an explosion and keeps playing', () => {
    const state = createState();
    state.players = [state.players[0]]; // p1 à (1, 1), hors du souffle
    state.enemies = [ghostAt(1, 2), ghostAt(3, 3)];
    state.explosions = [{ id: 'e1', position: { x: 1, y: 3 }, range: 1 }];

    const next = resolveGameRules(state);

    expect(next.enemies?.[0].alive).toBe(false);
    expect(next.enemies?.[1].alive).toBe(true);
    expect(next.status).toBe('playing');
  });

  it('cannot win a solo game with no enemies loaded', () => {
    const state = createState();
    state.players = [state.players[0]];
    state.enemies = [];

    expect(resolveGameRules(state)).toBe(state);
  });
});

function playerWithHp(id: string, x: number, y: number, hp: number) {
  return {
    id,
    position: { x, y },
    direction: 'down' as const,
    speed: 1,
    alive: true,
    health: hp,
    maxHealth: hp,
  };
}

function gardienAt(x: number, y: number, hp = 2) {
  return {
    id: 'gardien-1',
    type: 'gardien',
    difficulty: 'Moyen' as const,
    position: { x, y },
    stats: { speed: 0.75, hp, damage: 1 },
    abilities: [],
    alive: true,
  };
}

function bomberAt(x: number, y: number) {
  return {
    id: 'bomber-1',
    type: 'bomber',
    difficulty: 'Moyen' as const,
    position: { x, y },
    stats: { speed: 1, hp: 1, damage: 0 },
    abilities: ['is_immune_to_own_explosion' as const],
    alive: true,
  };
}

describe('explosion damage (#183 point 1)', () => {
  it('wounds a player with a life model instead of killing it', () => {
    const state = createState();
    state.players = [playerWithHp('p1', 1, 1, 2)];
    state.explosions = [{ id: 'e1', position: { x: 1, y: 2 }, range: 1 }]; // souffle (1, 1)

    const next = resolveGameRules(state);

    expect(next.players[0].alive).toBe(true);
    expect(next.players[0].health).toBe(1);
    expect(next.players[0].maxHealth).toBe(2);
    expect(next.status).toBe('playing');
  });

  it('kills a 1 HP player and loses the solo game', () => {
    const state = createState();
    state.players = [playerWithHp('p1', 1, 1, 1)];
    state.explosions = [{ id: 'e1', position: { x: 1, y: 2 }, range: 1 }];

    const next = resolveGameRules(state);

    expect(next.players[0].alive).toBe(false);
    expect(next.players[0].health).toBe(0);
    expect(next.status).toBe('lost');
  });

  it('still kills a player without a life model instantly (legacy)', () => {
    const state = createState();
    state.players = [state.players[0]];
    state.explosions = [{ id: 'e1', position: { x: 1, y: 2 }, range: 1 }];

    const next = resolveGameRules(state);

    expect(next.players[0].alive).toBe(false);
    expect(next.status).toBe('lost');
  });

  // Avant l'invincibilité, les explosions d'un même tick se cumulaient
  // (3 -> 1 PV). Désormais le premier dégât pose `invincibleMs` : la
  // seconde explosion du tick ne blesse plus.
  it('only the first explosion of the tick wounds (invincibility)', () => {
    const state = createState();
    state.players = [playerWithHp('p1', 1, 1, 3)];
    state.explosions = [
      { id: 'e1', position: { x: 1, y: 2 }, range: 1 }, // souffle (1, 1)
      { id: 'e2', position: { x: 2, y: 1 }, range: 1 }, // souffle (1, 1) aussi
    ];

    const next = resolveGameRules(state);

    expect(next.players[0].alive).toBe(true);
    expect(next.players[0].health).toBe(2);
  });

  it('lets a 2 HP enemy (Gardien) survive a 1 damage explosion', () => {
    const state = createState();
    state.players = [state.players[0]]; // p1 à (1, 1), hors du souffle
    state.enemies = [gardienAt(1, 2)];
    state.explosions = [{ id: 'e1', position: { x: 1, y: 3 }, range: 1 }]; // souffle (1, 2)

    const next = resolveGameRules(state);

    expect(next.enemies?.[0].alive).toBe(true);
    expect(next.enemies?.[0].stats.hp).toBe(1);
    expect(next.status).toBe('playing');
  });

  it('kills a 2 HP enemy with a 2 damage explosion and wins the solo game', () => {
    const state = createState();
    state.players = [state.players[0]];
    state.enemies = [gardienAt(1, 2)];
    state.explosions = [{ id: 'e1', position: { x: 1, y: 3 }, range: 1, damage: 2 }];

    const next = resolveGameRules(state);

    expect(next.enemies?.[0].alive).toBe(false);
    expect(next.enemies?.[0].stats.hp).toBe(0);
    expect(next.status).toBe('won');
  });

  it('clamps a defeated enemy to 0 HP when a bomb deals excess damage', () => {
    const state = createState();
    state.players = [state.players[0]]; // p1 à (1, 1), hors du souffle
    state.enemies = [gardienAt(1, 2)];
    state.bombs = [{ id: 'b1', ownerId: 'p1', position: { x: 1, y: 3 }, range: 1, timer: 1, damage: 3 }];

    const next = tick(state);

    expect(next.enemies?.[0].alive).toBe(false);
    expect(next.enemies?.[0].stats.hp).toBe(0);
    expect(next.status).toBe('won');
  });

  it('keeps a Bomber immune to its own bomb but not to the others’', () => {
    const state = createState();
    state.players = [{ ...state.players[0], position: { x: 4, y: 4 } }]; // hors du souffle
    state.enemies = [bomberAt(1, 2)];
    state.explosions = [
      { id: 'e1', position: { x: 1, y: 2 }, range: 1, ownerId: 'bomber-1' }, // sa propre bombe
    ];

    const afterOwnBomb = resolveGameRules(state);

    expect(afterOwnBomb.enemies?.[0].alive).toBe(true);
    expect(afterOwnBomb.enemies?.[0].stats.hp).toBe(1);

    const afterOtherBomb = resolveGameRules({
      ...state,
      explosions: [{ id: 'e2', position: { x: 1, y: 2 }, range: 1, ownerId: 'p1' }],
    });

    expect(afterOtherBomb.enemies?.[0].alive).toBe(false);
    expect(afterOtherBomb.enemies?.[0].stats.hp).toBe(0);
  });

  it('applies real damage through a full tick, including on the bomb owner’s cell', () => {
    // Un joueur n'a PAS (encore) l'immunité à sa propre bombe : la décision
    // de jeu reste à trancher, le test épingle le comportement actuel.
    const state = createState();
    state.players = [playerWithHp('p1', 2, 2, 3)];
    state.bombs = [{ id: 'b1', ownerId: 'p1', position: { x: 2, y: 2 }, range: 1, timer: 0 }];

    const next = tick(state);

    expect(next.explosions[0].ownerId).toBe('p1');
    expect(next.players[0].alive).toBe(true);
    expect(next.players[0].health).toBe(2);
  });

  it('lets an opponent’s bomb wound a player with a life model through tick', () => {
    const state = createState();
    state.players = [playerWithHp('p1', 1, 1, 2)];
    state.bombs = [{ id: 'b1', ownerId: 'p2', position: { x: 1, y: 2 }, range: 1, timer: 0 }];

    const next = tick(state);

    expect(next.explosions[0].ownerId).toBe('p2');
    expect(next.players[0].alive).toBe(true);
    expect(next.players[0].health).toBe(1);
  });

  it("n'applique les dégâts d'une même explosion qu'une fois, même si les règles se relancent", () => {
    const state = createState();
    state.players = [playerWithHp('p1', 1, 1, 3)];
    state.explosions = [{ id: 'e1', position: { x: 1, y: 2 }, range: 1 }]; // souffle (1, 1)

    const afterRules = resolveGameRules(state);
    expect(afterRules.players[0].health).toBe(2);

    // Le joueur se déplace alors que l'explosion est encore dans l'état
    // (movePlayer rappelle resolveGameRules) : pas de second dégât, même en
    // restant dans le souffle.
    const afterMove = movePlayer(afterRules, 'p1', 'down'); // (1, 1) -> (1, 2), centre du souffle
    expect(afterMove.players[0].position).toEqual({ x: 1, y: 2 });
    expect(afterMove.players[0].health).toBe(2);

    // Relancer les règles sur l'état inchangé non plus.
    expect(resolveGameRules(afterRules)).toBe(afterRules);
  });

  it("blessent une entité qui entre dans le souffle d'une explosion active — une seule fois", () => {
    const state = createState();
    state.players = [playerWithHp('p1', 2, 3, 3)]; // hors du souffle
    // Zone de e1 : (1,2), (0,2), (2,2), (1,1), (1,3).
    state.explosions = [{ id: 'e1', position: { x: 1, y: 2 }, range: 1 }];

    const before = resolveGameRules(state);
    expect(before.players[0].health).toBe(3); // hors zone : intact

    const moved = movePlayer(before, 'p1', 'up'); // (2, 3) -> (2, 2) : dans le souffle
    expect(moved.players[0].position).toEqual({ x: 2, y: 2 });
    expect(moved.players[0].health).toBe(2); // blessé en entrant (contrat bots)

    const rechecked = resolveGameRules(moved); // toujours dans le souffle
    expect(rechecked.players[0].health).toBe(2); // pas de second coup
  });

  it("n'applique pas deux fois les dégâts d'une explosion à un ennemi", () => {
    const state = createState();
    state.players = [state.players[0]]; // p1 à (1, 1), hors du souffle
    state.enemies = [gardienAt(1, 2)];
    state.explosions = [{ id: 'e1', position: { x: 1, y: 3 }, range: 1 }]; // souffle (1, 2)

    const after = resolveGameRules(state);
    expect(after.enemies?.[0].alive).toBe(true);
    expect(after.enemies?.[0].stats.hp).toBe(1);

    const again = resolveGameRules(after);
    expect(again).toBe(after); // rien ne change : même état retourné
    expect(again.enemies?.[0].stats.hp).toBe(1);
  });

  it('conserve les PV entre plusieurs ticks sans nouvelle explosion', () => {
    const state = createState();
    state.players = [playerWithHp('p1', 1, 1, 3)];
    state.bombs = [{ id: 'b1', ownerId: 'p1', position: { x: 1, y: 2 }, range: 1, timer: 3 }];

    const t1 = tick(state); // mèche 2
    const t2 = tick(t1); // mèche 1
    expect(t2.players[0].health).toBe(3);

    const t3 = tick(t2); // explosion : 1 dégât
    expect(t3.players[0].health).toBe(2);

    const t4 = tick(t3); // pas d'explosion : PV conservés
    expect(t4.players[0].health).toBe(2);
    expect(t4.players[0].alive).toBe(true);
  });
});

describe('moveEnemy (#232)', () => {
  it('moves a living enemy one cell in the given direction', () => {
    const state = createState();
    state.enemies = [ghostAt(0, 0)];

    const next = moveEnemy(state, 'ghost-1', 'right');

    expect(next.enemies?.[0].position).toEqual({ x: 1, y: 0 });
    expect(state.enemies?.[0].position).toEqual({ x: 0, y: 0 });
  });

  it('lets an enemy enter a living player cell and initiate contact', () => {
    const state = createState();
    state.players = [state.players[0]]; // p1 à (1, 1)
    state.enemies = [ghostAt(0, 1)];

    const next = moveEnemy(state, 'ghost-1', 'up'); // (0, 1) -> (0, 0), pas de contact

    expect(next.enemies?.[0].position).toEqual({ x: 0, y: 0 });

    const onPlayer = moveEnemy(state, 'ghost-1', 'right'); // (0, 1) -> (1, 1) = p1

    expect(onPlayer.enemies?.[0].position).toEqual({ x: 1, y: 1 });
    expect(onPlayer.players[0].alive).toBe(false);
    expect(onPlayer.status).toBe('lost');
  });

  it('does not let two enemies overlap', () => {
    const state = createState();
    state.enemies = [ghostAt(0, 1), { ...ghostAt(1, 1), id: 'ghost-2' }];

    expect(moveEnemy(state, 'ghost-1', 'right')).toBe(state);
  });

  it('is blocked by a hard wall, like movePlayer', () => {
    const state = createState();
    state.map.tiles[0][1] = TileType.WALL;
    state.enemies = [ghostAt(0, 0)];

    expect(moveEnemy(state, 'ghost-1', 'right')).toBe(state);
  });

  it('ignores dead or missing enemies', () => {
    const state = createState();
    state.enemies = [ghostAt(0, 0, false)];

    expect(moveEnemy(state, 'ghost-1', 'right')).toBe(state);
    expect(moveEnemy(state, 'missing-enemy', 'right')).toBe(state);
  });
});

describe('wall-pass (boost canPassDestructible, discussion #6)', () => {
  it('laisse entrer dans un mur destructible SANS le détruire', () => {
    const state = createState();
    state.map.tiles[1][2] = TileType.WALL_DESTRUCTIBLE; // (x: 2, y: 1), à droite de p1
    state.players[0].abilities = { canPassDestructible: true };

    const next = movePlayer(state, 'p1', 'right');

    expect(next.players[0].position).toEqual({ x: 2, y: 1 });
    // Le mur est traversé sans être détruit (comportement du Ghost).
    expect(next.map.tiles[1][2]).toBe(TileType.WALL_DESTRUCTIBLE);
    // Et l'état d'origine n'est pas muté non plus.
    expect(state.map.tiles[1][2]).toBe(TileType.WALL_DESTRUCTIBLE);
    expect(state.players[0].position).toEqual({ x: 1, y: 1 });
  });

  it('le joueur peut repartir de la case de mur destructible où il est entré', () => {
    const state = createState();
    state.map.tiles[1][2] = TileType.WALL_DESTRUCTIBLE;
    state.players[0].abilities = { canPassDestructible: true };
    const onWall = movePlayer(state, 'p1', 'right');
    expect(onWall.players[0].position).toEqual({ x: 2, y: 1 });

    const back = movePlayer(onWall, 'p1', 'left');

    expect(back.players[0].position).toEqual({ x: 1, y: 1 });
    expect(back.map.tiles[1][2]).toBe(TileType.WALL_DESTRUCTIBLE);
  });

  it("reste bloqué par un mur destructible sans la capacité (ou avec le flag à false)", () => {
    const state = createState();
    state.map.tiles[1][2] = TileType.WALL_DESTRUCTIBLE;

    expect(canMoveTo(state, 'p1', { x: 2, y: 1 })).toBe(false);
    expect(movePlayer(state, 'p1', 'right')).toBe(state);

    state.players[0].abilities = { canPassDestructible: false };
    expect(canMoveTo(state, 'p1', { x: 2, y: 1 })).toBe(false);
    expect(movePlayer(state, 'p1', 'right')).toBe(state);
  });

  it('ne laisse pas traverser un mur SOLIDE, même avec la capacité', () => {
    const state = createState();
    state.map.tiles[1][2] = TileType.WALL;
    state.players[0].abilities = { canPassDestructible: true };

    expect(canMoveTo(state, 'p1', { x: 2, y: 1 })).toBe(false);
    expect(movePlayer(state, 'p1', 'right')).toBe(state);
  });

  it('ne concerne que le joueur qui a la capacité', () => {
    const state = createState();
    state.map.tiles[1][2] = TileType.WALL_DESTRUCTIBLE; // à droite de p1
    state.map.tiles[3][2] = TileType.WALL_DESTRUCTIBLE; // à gauche de p2
    state.players[0].abilities = { canPassDestructible: true };

    expect(canMoveTo(state, 'p1', { x: 2, y: 1 })).toBe(true);
    expect(canMoveTo(state, 'p2', { x: 2, y: 3 })).toBe(false);
  });
});
