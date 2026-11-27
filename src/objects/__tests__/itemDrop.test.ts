import { describe, it, expect } from 'vitest';
import type { Position } from '../../../types/Position';
import { ITEM_DROP_CHANCE } from '../config';
import { maybeDropItem, rollItemDrop, pickBoostType, rollItemType } from '../itemDrop';
import { BOOST_EFFECTS } from '../items';
import { createRng } from '../../generation/rng';

const pos: Position = { x: 3, y: 4 };

// Dérivées du catalogue partagé (source de vérité) : un nouveau bonus ajouté
// à BOOST_EFFECTS ne doit pas casser ces assertions.
const BOOST_TYPES = Object.keys(BOOST_EFFECTS);
const BOOST_STATS = Object.values(BOOST_EFFECTS).map((effect) => effect.stat);

describe("rollItemDrop", () => {
  it("retourne false quand rng >= ITEM_DROP_CHANCE", () => {
    const rng = () => 0.9;
    expect(rollItemDrop(rng)).toBe(false);
  });

  it("retourne true quand rng < ITEM_DROP_CHANCE", () => {
    const rng = () => 0.1;
    expect(rollItemDrop(rng)).toBe(true);
  });

  it("retourne false si rng === ITEM_DROP_CHANCE (strict <)", () => {
    const rng = () => ITEM_DROP_CHANCE;
    expect(rollItemDrop(rng)).toBe(false);
  });

  it("retourne true juste en dessous du seuil (ITEM_DROP_CHANCE * 0.99)", () => {
    const rng = () => ITEM_DROP_CHANCE * 0.99;
    expect(rollItemDrop(rng)).toBe(true);
  });
});

describe("rollItemType", () => {
  it("retourne 'boost' quand rng * total < poids boost", () => {
    // poids boost=3, heart=1, total=4 → boost si rng*4 < 3 → rng < 0.75
    const rng = () => 0.5; // 0.5*4=2 < 3 → boost
    expect(rollItemType(rng)).toBe('boost');
  });

  it("retourne 'heart' quand rng * total >= poids boost", () => {
    const rng = () => 0.9; // 0.9*4=3.6 >= 3 → heart
    expect(rollItemType(rng)).toBe('heart');
  });
});

describe("pickBoostType", () => {
  it("retourne toujours un type du catalogue", () => {
    const rng = createRng(42);
    for (let i = 0; i < 100; i++) {
      const type = pickBoostType(rng);
      expect(BOOST_TYPES).toContain(type);
    }
  });

  it("meme seed → meme type", () => {
    const a = pickBoostType(createRng(7));
    const b = pickBoostType(createRng(7));
    expect(a).toBe(b);
  });
});

describe("maybeDropItem", () => {
  it("retourne undefined si le tirage échoue (rng >= CHANCE)", () => {
    const rng = () => 0.99;
    expect(maybeDropItem('id-1', pos, rng)).toBeUndefined();
  });

  it("retourne un item si le tirage réussit (rng < CHANCE)", () => {
    let call = 0;
    const rng = () => {
      call++;
      return call === 1 ? 0.1 : 0.2;
    };
    const item = maybeDropItem('id-1', pos, rng);
    expect(item).toBeDefined();
    expect(item!.id).toBe('id-1');
    expect(item!.position).toEqual(pos);
    expect(['boost', 'heart']).toContain(item!.itemType);
  });

  it("l'item a un effet valide (stat + value définis)", () => {
    const rng = createRng(99);
    for (let i = 0; i < 50; i++) {
      const item = maybeDropItem(`id-${i}`, pos, rng);
      if (item) {
        expect(['boost', 'heart']).toContain(item.itemType);
        expect(item.position).toEqual(pos);
        expect(item.effect.stat).toBeDefined();
        expect(item.effect.value).toBeDefined();
      }
    }
  });

  it("les heart ont un healAmount > 0 et stat 'health'", () => {
    let found = false;
    for (let seed = 1; seed < 100; seed++) {
      const item = maybeDropItem('id', pos, createRng(seed));
      if (item && item.itemType === 'heart') {
        found = true;
        expect(item.effect.stat).toBe('health');
        expect(item.effect.value).toBeGreaterThan(0);
        break;
      }
    }
    expect(found).toBe(true);
  });

  it("les boost ont un stat du catalogue", () => {
    let found = false;
    for (let seed = 1; seed < 100; seed++) {
      const item = maybeDropItem('id', pos, createRng(seed));
      if (item && item.itemType === 'boost') {
        found = true;
        expect(BOOST_STATS).toContain(item.effect.stat);
        break;
      }
    }
    expect(found).toBe(true);
  });

  it("position de l'item = position du bloc détruit", () => {
    const rng = () => 0.0;
    const item = maybeDropItem('id-1', { x: 7, y: 2 }, rng);
    expect(item).toBeDefined();
    expect(item!.position).toEqual({ x: 7, y: 2 });
  });

  it("boost tombe environ 3x plus souvent que heart (1000 tirages, poids 3:1)", () => {
    let boosts = 0;
    let hearts = 0;
    for (let i = 0; i < 1000; i++) {
      const type = rollItemType(createRng(i));
      if (type === 'boost') boosts++;
      else hearts++;
    }
    expect(boosts).toBeGreaterThan(hearts * 2);
  });
});
