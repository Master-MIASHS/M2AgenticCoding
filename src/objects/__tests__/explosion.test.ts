import { describe, expect, it } from 'vitest';
import type { Explosion } from '../../../types/Explosion';
import { TileType } from '../../../types/Map';
import { isHitByExplosion } from '../../core/rules';
import { createEmptyMap } from '../../generation/grid';
import type { Bomb } from '../../../types/Bomb';
import { collectDestructibleHit, computeBlastZone, resolveChainReaction } from '../explosion';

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

describe('collectDestructibleHit', () => {
  it('dédoublonne un mur touché par deux bombes de la même chaîne (#183, point 2)', () => {
    const map = createEmptyMap(9, 9);
    map.tiles[4][3] = TileType.WALL_DESTRUCTIBLE;
    const bombs = [bomb('a', 1, 4), bomb('b', 5, 4)];
    const chain = resolveChainReaction(map, bombs, ['a', 'b']);

    // Le flatMap du Core doublonnait ce mur (un tirage d'item par doublon).
    expect(chain.flatMap(({ zone }) => zone.destructibleHit)).toHaveLength(2);
    expect(collectDestructibleHit(chain)).toEqual([{ x: 3, y: 4 }]);
  });

  it("garde tous les murs distincts, dans l'ordre d'explosion", () => {
    const map = createEmptyMap(9, 9);
    map.tiles[3][1] = TileType.WALL_DESTRUCTIBLE;
    map.tiles[4][6] = TileType.WALL_DESTRUCTIBLE;
    const bombs = [bomb('a', 1, 4), bomb('b', 3, 4, 3)];

    expect(collectDestructibleHit(resolveChainReaction(map, bombs, ['a']))).toEqual([
      { x: 1, y: 3 },
      { x: 6, y: 4 },
    ]);
  });

  it('ne renvoie rien pour une chaîne vide', () => {
    expect(collectDestructibleHit([])).toEqual([]);
  });
});
