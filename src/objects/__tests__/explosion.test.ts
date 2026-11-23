import { describe, expect, it, vi } from 'vitest';

// Valeur distincte de la vraie config (1) : un `1` en dur à la place de
// BOMB_DEFAULT_DAMAGE dans explosion.ts doit faire échouer le test du repli.
vi.mock('../config', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../config')>()),
  BOMB_DEFAULT_DAMAGE: 5,
}));
import type { Explosion } from '../../../types/Explosion';
import { TileType } from '../../../types/Map';
import { isHitByExplosion } from '../../core/rules';
import { createEmptyMap } from '../../generation/grid';
import { BOMB_DEFAULT_DAMAGE } from '../config';
import type { GameMap } from '../../../types/Map';
import type { Bomb } from '../../../types/Bomb';
import {
  applyExplosionDamage,
  computeBlastZone,
  getHitIds,
  resolveChainReaction,
  type ExplosionTarget,
} from '../explosion';

const byPosition = (a: { x: number; y: number }, b: { x: number; y: number }) =>
  a.y - b.y || a.x - b.x;

describe('computeBlastZone', () => {
  it('étend une croix de `range` cases autour de la bombe, centre inclus', () => {
    const map = createEmptyMap(7, 7);

    const { cells, destructibleHit } = computeBlastZone(map, { position: { x: 3, y: 3 }, range: 2 });

    expect([...cells].sort(byPosition)).toEqual(
      [
        { x: 3, y: 1 },
        { x: 3, y: 2 },
        { x: 1, y: 3 },
        { x: 2, y: 3 },
        { x: 3, y: 3 },
        { x: 4, y: 3 },
        { x: 5, y: 3 },
        { x: 3, y: 4 },
        { x: 3, y: 5 },
      ].sort(byPosition),
    );
    expect(destructibleHit).toEqual([]);
  });

  it('ne touche que le centre quand la portée est nulle', () => {
    const map = createEmptyMap(5, 5);

    const { cells } = computeBlastZone(map, { position: { x: 2, y: 2 }, range: 0 });

    expect(cells).toEqual([{ x: 2, y: 2 }]);
  });

  it("s'arrête devant un mur indestructible, sans le compter ni le signaler", () => {
    const map = createEmptyMap(7, 7);
    map.tiles[3][5] = TileType.WALL;

    const { cells, destructibleHit } = computeBlastZone(map, { position: { x: 3, y: 3 }, range: 3 });

    expect(cells).toContainEqual({ x: 4, y: 3 });
    expect(cells).not.toContainEqual({ x: 5, y: 3 });
    expect(cells).not.toContainEqual({ x: 6, y: 3 });
    expect(destructibleHit).toEqual([]);
  });

  it("s'arrête devant un mur destructible, qu'il signale sans le compter dans `cells`", () => {
    const map = createEmptyMap(7, 7);
    map.tiles[3][5] = TileType.WALL_DESTRUCTIBLE;

    const { cells, destructibleHit } = computeBlastZone(map, { position: { x: 3, y: 3 }, range: 3 });

    expect(cells).toContainEqual({ x: 4, y: 3 });
    expect(cells).not.toContainEqual({ x: 5, y: 3 });
    expect(cells).not.toContainEqual({ x: 6, y: 3 });
    expect(destructibleHit).toEqual([{ x: 5, y: 3 }]);
  });

  it("ne détruit que le premier mur d'une branche", () => {
    const map = createEmptyMap(7, 7);
    map.tiles[3][4] = TileType.WALL_DESTRUCTIBLE;
    map.tiles[3][5] = TileType.WALL_DESTRUCTIBLE;

    const { destructibleHit } = computeBlastZone(map, { position: { x: 3, y: 3 }, range: 3 });

    expect(destructibleHit).toEqual([{ x: 4, y: 3 }]);
  });

  it('signale un mur destructible par branche bloquée', () => {
    const map = createEmptyMap(7, 7);
    map.tiles[2][3] = TileType.WALL_DESTRUCTIBLE;
    map.tiles[3][2] = TileType.WALL_DESTRUCTIBLE;

    const { destructibleHit } = computeBlastZone(map, { position: { x: 3, y: 3 }, range: 2 });

    expect([...destructibleHit].sort(byPosition)).toEqual(
      [
        { x: 3, y: 2 },
        { x: 2, y: 3 },
      ].sort(byPosition),
    );
  });

  it("s'arrête aux bords de la carte", () => {
    const map = createEmptyMap(5, 5);

    const { cells } = computeBlastZone(map, { position: { x: 0, y: 0 }, range: 3 });

    expect([...cells].sort(byPosition)).toEqual(
      [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        { x: 2, y: 0 },
        { x: 3, y: 0 },
        { x: 0, y: 1 },
        { x: 0, y: 2 },
        { x: 0, y: 3 },
      ].sort(byPosition),
    );
  });

  it('ne renvoie rien pour une bombe hors de la carte', () => {
    const map = createEmptyMap(5, 5);

    expect(computeBlastZone(map, { position: { x: 9, y: 9 }, range: 2 })).toEqual({
      cells: [],
      destructibleHit: [],
    });
  });

  it('ne modifie ni la carte ni la bombe', () => {
    const map = createEmptyMap(5, 5);
    map.tiles[2][3] = TileType.WALL_DESTRUCTIBLE;
    const mapBefore = JSON.parse(JSON.stringify(map));
    const bomb = { position: { x: 2, y: 2 }, range: 2 };

    computeBlastZone(map, bomb);

    expect(map).toEqual(mapBefore);
    expect(bomb).toEqual({ position: { x: 2, y: 2 }, range: 2 });
  });

  it('donne les mêmes cases que isHitByExplosion du Core', () => {
    const map = createEmptyMap(9, 9);
    map.tiles[4][6] = TileType.WALL;
    map.tiles[2][4] = TileType.WALL_DESTRUCTIBLE;
    map.tiles[4][1] = TileType.WALL_DESTRUCTIBLE;
    map.tiles[7][4] = TileType.WALL;
    const bomb = { position: { x: 4, y: 4 }, range: 4 };
    const explosion: Explosion = { id: 'e', ...bomb };

    const { cells } = computeBlastZone(map, bomb);

    const expected = [];
    for (let y = 0; y < map.height; y += 1) {
      for (let x = 0; x < map.width; x += 1) {
        if (isHitByExplosion(map, explosion, { x, y })) {
          expected.push({ x, y });
        }
      }
    }
    expect([...cells].sort(byPosition)).toEqual(expected.sort(byPosition));
  });
});

function bomb(id: string, x: number, y: number, range = 2, damage?: number): Bomb {
  return { id, ownerId: 'p1', position: { x, y }, range, timer: 3, ...(damage === undefined ? {} : { damage }) };
}

const ids = (result: ReturnType<typeof resolveChainReaction>) => result.map((e) => e.bomb.id);

describe('resolveChainReaction', () => {
  it("ne fait exploser que la bombe de départ quand aucune autre n'est touchée", () => {
    const map = createEmptyMap(9, 9);
    const bombs = [bomb('a', 1, 1), bomb('b', 7, 7)];

    expect(ids(resolveChainReaction(map, bombs, ['a']))).toEqual(['a']);
  });

  it('propage la chaîne de bombe en bombe, dans cet ordre', () => {
    const map = createEmptyMap(9, 9);
    const bombs = [bomb('a', 1, 4), bomb('b', 3, 4), bomb('c', 5, 4)];

    expect(ids(resolveChainReaction(map, bombs, ['a']))).toEqual(['a', 'b', 'c']);
  });

  it('ne déclenche pas une bombe hors de portée', () => {
    const map = createEmptyMap(9, 9);
    const bombs = [bomb('a', 1, 4), bomb('far', 6, 4)];

    expect(ids(resolveChainReaction(map, bombs, ['a']))).toEqual(['a']);
  });

  it('est coupée par un mur', () => {
    const map = createEmptyMap(9, 9);
    map.tiles[4][2] = TileType.WALL;
    const bombs = [bomb('a', 1, 4), bomb('b', 3, 4)];

    expect(ids(resolveChainReaction(map, bombs, ['a']))).toEqual(['a']);
  });

  it('est aussi coupée par un mur destructible', () => {
    const map = createEmptyMap(9, 9);
    map.tiles[4][2] = TileType.WALL_DESTRUCTIBLE;
    const bombs = [bomb('a', 1, 4), bomb('b', 3, 4)];

    expect(ids(resolveChainReaction(map, bombs, ['a']))).toEqual(['a']);
  });

  it('fait exploser une seule fois deux bombes qui se touchent mutuellement', () => {
    const map = createEmptyMap(9, 9);
    const bombs = [bomb('a', 2, 4), bomb('b', 4, 4)];

    expect(ids(resolveChainReaction(map, bombs, ['a']))).toEqual(['a', 'b']);
  });

  it('déclenche plusieurs bombes à partir d\'une seule', () => {
    const map = createEmptyMap(9, 9);
    const bombs = [bomb('a', 4, 4), bomb('up', 4, 2), bomb('left', 2, 4)];

    expect(ids(resolveChainReaction(map, bombs, ['a']))).toEqual(['a', 'up', 'left']);
  });

  it('accepte plusieurs bombes de départ sans doublon', () => {
    const map = createEmptyMap(9, 9);
    const bombs = [bomb('a', 1, 1), bomb('b', 7, 7)];

    expect(ids(resolveChainReaction(map, bombs, ['a', 'b', 'a']))).toEqual(['a', 'b']);
  });

  it('ignore les identifiants inconnus', () => {
    const map = createEmptyMap(9, 9);
    const bombs = [bomb('a', 1, 1)];

    expect(resolveChainReaction(map, bombs, ['inconnu'])).toEqual([]);
  });

  it('garde la portée et les dégâts propres à chaque bombe', () => {
    const map = createEmptyMap(9, 9);
    const bombs = [bomb('a', 1, 4, 2, 1), bomb('b', 3, 4, 4, 5)];

    const result = resolveChainReaction(map, bombs, ['a']);

    expect(result[0].bomb.damage).toBe(1);
    expect(result[1].bomb.damage).toBe(5);
    expect(result[1].zone.cells).toContainEqual({ x: 7, y: 4 });
    expect(result[0].zone.cells).not.toContainEqual({ x: 5, y: 4 });
  });

  it('ne modifie ni la carte ni les bombes', () => {
    const map = createEmptyMap(9, 9);
    const bombs = [bomb('a', 1, 4), bomb('b', 3, 4)];
    const mapBefore = JSON.parse(JSON.stringify(map));
    const bombsBefore = JSON.parse(JSON.stringify(bombs));

    resolveChainReaction(map, bombs, ['a']);

    expect(map).toEqual(mapBefore);
    expect(bombs).toEqual(bombsBefore);
  });
});

interface Fighter extends ExplosionTarget {
  health: number;
}

function damage(fighter: Fighter, amount: number): Fighter {
  return { ...fighter, health: fighter.health - amount };
}

const explosion: Explosion = { id: 'exp-1', position: { x: 2, y: 2 }, range: 1, damage: 1 };

/** Zone en croix simplifiée : touché si même x ou même y que le centre. */
const crossHit = (e: Explosion, p: { x: number; y: number }) =>
  p.x === e.position.x || p.y === e.position.y;

describe('getHitIds', () => {
  it('retient uniquement les cibles dans la zone (isHit)', () => {
    const targets: Fighter[] = [
      { id: 'a', position: { x: 2, y: 3 }, health: 1 }, // même x -> touché
      { id: 'b', position: { x: 9, y: 9 }, health: 1 }, // hors zone
    ];
    expect(getHitIds(explosion, targets, crossHit)).toEqual(['a']);
  });

  it("exclut le poseur immunisé contre sa propre explosion (Bomber)", () => {
    const bomber: Fighter = {
      id: 'bomber-1',
      position: { x: 2, y: 2 },
      health: 1,
      immuneToOwnExplosion: true,
    };
    expect(getHitIds(explosion, [bomber], crossHit, 'bomber-1')).toEqual([]);
  });

  it('un Bomber reste vulnérable à une explosion dont il n\'est pas le poseur', () => {
    const bomber: Fighter = {
      id: 'bomber-1',
      position: { x: 2, y: 2 },
      health: 1,
      immuneToOwnExplosion: true,
    };
    expect(getHitIds(explosion, [bomber], crossHit, 'another-player')).toEqual(['bomber-1']);
  });

  it("l'immunité ne protège pas les autres cibles dans la zone", () => {
    const bomber: Fighter = {
      id: 'bomber-1',
      position: { x: 2, y: 2 },
      health: 1,
      immuneToOwnExplosion: true,
    };
    const victim: Fighter = { id: 'p2', position: { x: 2, y: 4 }, health: 1 };
    expect(getHitIds(explosion, [bomber, victim], crossHit, 'bomber-1')).toEqual(['p2']);
  });
});

describe('applyExplosionDamage', () => {
  it('inflige les dégâts uniquement aux cibles touchées', () => {
    const targets: Fighter[] = [
      { id: 'a', position: { x: 2, y: 2 }, health: 3 },
      { id: 'b', position: { x: 9, y: 9 }, health: 3 },
    ];
    const result = applyExplosionDamage(explosion, targets, crossHit, damage);
    expect(result.hitIds).toEqual(['a']);
    expect(result.targets.find((t) => t.id === 'a')?.health).toBe(2);
    expect(result.targets.find((t) => t.id === 'b')?.health).toBe(3);
  });

  it('ne modifie pas une cible immunisée contre sa propre explosion', () => {
    const bomber: Fighter = {
      id: 'bomber-1',
      position: { x: 2, y: 2 },
      health: 1,
      immuneToOwnExplosion: true,
    };
    const result = applyExplosionDamage(explosion, [bomber], crossHit, damage, 'bomber-1');
    expect(result.hitIds).toEqual([]);
    expect(result.targets[0]).toBe(bomber);
  });

  it("ne mute pas le tableau ni les cibles d'entrée", () => {
    const targets: Fighter[] = [{ id: 'a', position: { x: 2, y: 2 }, health: 3 }];
    applyExplosionDamage(explosion, targets, crossHit, damage);
    expect(targets[0].health).toBe(3);
  });

  it("applique `explosion.damage` (ici 2), pas une valeur fixe", () => {
    const strong: Explosion = { ...explosion, damage: 2 };
    const targets: Fighter[] = [{ id: 'a', position: { x: 2, y: 2 }, health: 3 }];
    const result = applyExplosionDamage(strong, targets, crossHit, damage);
    expect(result.targets[0].health).toBe(1);
  });

  it('retombe sur BOMB_DEFAULT_DAMAGE (mockée à 5) quand `explosion.damage` est absent', () => {
    const noDamage: Explosion = { id: 'exp-default', position: { x: 2, y: 2 }, range: 1 };
    const targets: Fighter[] = [{ id: 'a', position: { x: 2, y: 2 }, health: 10 }];
    const result = applyExplosionDamage(noDamage, targets, crossHit, damage);
    expect(BOMB_DEFAULT_DAMAGE).toBe(5);
    expect(result.targets[0].health).toBe(5);
  });

  it('touche plusieurs cibles à la fois', () => {
    const targets: Fighter[] = [
      { id: 'a', position: { x: 2, y: 2 }, health: 3 },
      { id: 'b', position: { x: 2, y: 3 }, health: 3 },
      { id: 'c', position: { x: 1, y: 2 }, health: 3 },
    ];
    const result = applyExplosionDamage({ ...explosion, damage: 2 }, targets, crossHit, damage);
    expect(result.hitIds).toEqual(['a', 'b', 'c']);
    expect(result.targets.map((t) => t.health)).toEqual([1, 1, 1]);
  });

  it("touche une cible immunisée quand `ownerId` est absent (poseur inconnu)", () => {
    const bomber: Fighter = {
      id: 'bomber-1',
      position: { x: 2, y: 2 },
      health: 3,
      immuneToOwnExplosion: true,
    };
    const result = applyExplosionDamage(explosion, [bomber], crossHit, damage);
    expect(result.hitIds).toEqual(['bomber-1']);
    expect(result.targets[0].health).toBe(2);
  });
});

describe('applyExplosionDamage avec isHitByExplosion du Core', () => {
  it("un mur qui arrête le souffle protège la cible derrière lui", () => {
    const map: GameMap = createEmptyMap(7, 7);
    map.tiles[3][4] = TileType.WALL;
    const blast: Explosion = { id: 'exp-core', position: { x: 3, y: 3 }, range: 3, damage: 2 };
    const coreHit = (e: Explosion, p: { x: number; y: number }) => isHitByExplosion(map, e, p);
    const targets: Fighter[] = [
      { id: 'devant', position: { x: 3, y: 5 }, health: 3 },
      { id: 'derriere-mur', position: { x: 5, y: 3 }, health: 3 },
    ];

    const result = applyExplosionDamage(blast, targets, coreHit, damage);

    expect(result.hitIds).toEqual(['devant']);
    expect(result.targets.find((t) => t.id === 'devant')?.health).toBe(1);
    expect(result.targets.find((t) => t.id === 'derriere-mur')?.health).toBe(3);
  });
});
