import { describe, expect, it, vi } from 'vitest';
import type { Effect } from '../../../types/Effect';
import { EFFECT_DURATIONS } from '../config';

// Config mockée avec des valeurs distinctes des vraies (9/7/8 au lieu de
// 15/15/10) : une durée en dur dans items.ts ferait échouer les tests
// (cf. #203).
vi.mock('../config', () => ({
  EFFECT_DURATIONS: { speed: 9, shield: 7, ability: 8 },
}));
import {
  BOOST_EFFECTS,
  createBoostItem,
  createHeartItem,
  pickUpItem,
  type PickupTarget,
} from '../items';

interface Fighter extends PickupTarget {
  speed: number;
  health: number;
}

function applyEffect(fighter: Fighter, effect: Effect): Fighter {
  if (effect.stat === 'speed' && typeof effect.value === 'number') {
    return { ...fighter, speed: fighter.speed + effect.value };
  }
  if (effect.stat === 'health' && typeof effect.value === 'number') {
    return { ...fighter, health: fighter.health + effect.value };
  }
  return fighter;
}

describe('catalogue de boosts', () => {
  it('bomb_up accorde +1 bombCapacity', () => {
    expect(BOOST_EFFECTS.bomb_up).toEqual({ stat: 'bombCapacity', value: 1 });
  });

  it('range_up accorde +1 bombRange', () => {
    expect(BOOST_EFFECTS.range_up).toEqual({ stat: 'bombRange', value: 1 });
  });

  it('speed_up a une valeur numérique positive', () => {
    expect(BOOST_EFFECTS.speed_up.stat).toBe('speed');
    expect(BOOST_EFFECTS.speed_up.value).toBeGreaterThan(0);
  });

  it('shield est temporaire (a une duration)', () => {
    expect(BOOST_EFFECTS.shield.stat).toBe('shield');
    expect(BOOST_EFFECTS.shield.duration).toBeGreaterThan(0);
  });

  it('wall_pass accorde la capacité canPassDestructible pendant EFFECT_DURATIONS.ability (mockée à 8) (#160)', () => {
    expect(BOOST_EFFECTS.wall_pass).toEqual({
      stat: 'ability',
      value: 'canPassDestructible',
      duration: EFFECT_DURATIONS.ability,
    });
    // La durée doit être lue dans la config, pas codée en dur.
    expect(BOOST_EFFECTS.wall_pass.duration).toBe(8);
  });

  it('createBoostItem construit un Item cohérent avec le catalogue', () => {
    const item = createBoostItem('item-1', { x: 3, y: 4 }, 'range_up');
    expect(item).toEqual({
      id: 'item-1',
      position: { x: 3, y: 4 },
      itemType: 'boost',
      effect: BOOST_EFFECTS.range_up,
    });
  });

  it('createBoostItem construit un item wall_pass cohérent avec le catalogue', () => {
    const item = createBoostItem('item-1', { x: 3, y: 4 }, 'wall_pass');
    expect(item).toEqual({
      id: 'item-1',
      position: { x: 3, y: 4 },
      itemType: 'boost',
      effect: BOOST_EFFECTS.wall_pass,
    });
  });

  it('speed_up est temporaire : sa durée est lue dans la config (mockée à 9) (#160)', () => {
    expect(BOOST_EFFECTS.speed_up.duration).toBe(9);
  });

  it('shield est temporaire : sa durée est lue dans la config (mockée à 7) (#160)', () => {
    expect(BOOST_EFFECTS.shield.duration).toBe(7);
  });

  it('bomb_up et range_up sont permanents (pas de duration)', () => {
    expect(BOOST_EFFECTS.bomb_up.duration).toBeUndefined();
    expect(BOOST_EFFECTS.range_up.duration).toBeUndefined();
  });

  it("createBoostItem copie l'effet : modifier un item ne touche pas le catalogue", () => {
    const first = createBoostItem('item-1', { x: 0, y: 0 }, 'shield');
    first.effect.value = 99;
    first.effect.duration = 1;
    expect(BOOST_EFFECTS.shield).toEqual({ stat: 'shield', value: 2, duration: EFFECT_DURATIONS.shield });
    const second = createBoostItem('item-2', { x: 1, y: 0 }, 'shield');
    expect(second.effect).toEqual({ stat: 'shield', value: 2, duration: EFFECT_DURATIONS.shield });
    expect(second.effect).not.toBe(first.effect);
  });

  it.each([0, -3, Number.NaN, Number.POSITIVE_INFINITY])(
    'createHeartItem refuse un soin invalide (%s)',
    (healAmount) => {
      expect(() => createHeartItem('h', { x: 0, y: 0 }, healAmount)).toThrow(RangeError);
    },
  );

  it('createHeartItem construit un Item de type heart avec le soin demandé', () => {
    const item = createHeartItem('item-2', { x: 0, y: 0 }, 2);
    expect(item).toEqual({
      id: 'item-2',
      position: { x: 0, y: 0 },
      itemType: 'heart',
      effect: { stat: 'health', value: 2 },
    });
  });
});

describe('pickUpItem', () => {
  it("applique l'effet quand la cible est sur la case de l'item", () => {
    const item = createBoostItem('item-1', { x: 1, y: 1 }, 'speed_up');
    const fighter: Fighter = { id: 'p1', position: { x: 1, y: 1 }, speed: 1, health: 3 };
    const result = pickUpItem(item, fighter, applyEffect);
    expect(result.pickedUp).toBe(true);
    expect(result.target.speed).toBe(1.5);
  });

  it('ne fait rien si la cible est sur une autre case', () => {
    const item = createBoostItem('item-1', { x: 1, y: 1 }, 'speed_up');
    const fighter: Fighter = { id: 'p1', position: { x: 5, y: 5 }, speed: 1, health: 3 };
    const result = pickUpItem(item, fighter, applyEffect);
    expect(result.pickedUp).toBe(false);
    expect(result.target).toBe(fighter);
  });

  it('ne ramasse pas si la cible est sur la même colonne mais une autre ligne', () => {
    const item = createBoostItem('item-1', { x: 1, y: 1 }, 'speed_up');
    const fighter: Fighter = { id: 'p1', position: { x: 1, y: 2 }, speed: 1, health: 3 };
    const result = pickUpItem(item, fighter, applyEffect);
    expect(result.pickedUp).toBe(false);
    expect(result.target).toBe(fighter);
  });

  it('ne ramasse pas si la cible est sur la même ligne mais une autre colonne', () => {
    const item = createBoostItem('item-1', { x: 1, y: 1 }, 'speed_up');
    const fighter: Fighter = { id: 'p1', position: { x: 2, y: 1 }, speed: 1, health: 3 };
    expect(pickUpItem(item, fighter, applyEffect).pickedUp).toBe(false);
  });

  it("un cœur restaure de la vie au ramassage", () => {
    const heart = createHeartItem('h1', { x: 2, y: 2 }, 1);
    const fighter: Fighter = { id: 'p1', position: { x: 2, y: 2 }, speed: 1, health: 1 };
    const result = pickUpItem(heart, fighter, applyEffect);
    expect(result.pickedUp).toBe(true);
    expect(result.target.health).toBe(2);
  });

  it("ne mute pas la cible d'origine", () => {
    const item = createBoostItem('item-1', { x: 1, y: 1 }, 'bomb_up');
    const fighter: Fighter = { id: 'p1', position: { x: 1, y: 1 }, speed: 1, health: 3 };
    pickUpItem(item, fighter, applyEffect);
    expect(fighter.speed).toBe(1);
  });
});
