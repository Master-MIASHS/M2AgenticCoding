import { describe, expect, it } from 'vitest';
import type { Explosion } from '../../../types/Explosion';
import { applyExplosionDamage, getHitIds, type ExplosionTarget } from '../explosion';

interface Fighter extends ExplosionTarget {
  health: number;
}

function damage(fighter: Fighter, amount: number): Fighter {
  return { ...fighter, health: fighter.health - amount };
}

const explosion: Explosion = { id: 'exp-1', position: { x: 2, y: 2 }, range: 1 };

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
    const result = applyExplosionDamage(explosion, targets, crossHit, 1, damage);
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
    const result = applyExplosionDamage(explosion, [bomber], crossHit, 1, damage, 'bomber-1');
    expect(result.hitIds).toEqual([]);
    expect(result.targets[0]).toBe(bomber);
  });

  it("ne mute pas le tableau ni les cibles d'entrée", () => {
    const targets: Fighter[] = [{ id: 'a', position: { x: 2, y: 2 }, health: 3 }];
    applyExplosionDamage(explosion, targets, crossHit, 1, damage);
    expect(targets[0].health).toBe(3);
  });
});
