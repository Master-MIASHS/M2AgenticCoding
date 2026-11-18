import { describe, expect, it } from 'vitest';
import type { Effect } from '../../../types/Effect';
import type { Player } from '../../../types/Player';
import { applyDamage, applyEffect, createCharacter } from '../characterModel';

const player: Player = {
  id: 'p1',
  position: { x: 1, y: 1 },
  direction: 'down',
  speed: 1,
  alive: true,
};

describe('createCharacter', () => {
  it('démarre avec la vie au maximum', () => {
    const c = createCharacter(player, 3);
    expect(c.health).toBe(3);
    expect(c.maxHealth).toBe(3);
    expect(c.id).toBe('p1');
  });

  it('démarre à 0 PV si le joueur est déjà mort', () => {
    expect(createCharacter({ ...player, alive: false }, 3).health).toBe(0);
  });

  it('rejette un maxHealth nul, négatif ou non fini', () => {
    for (const maxHealth of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => createCharacter(player, maxHealth)).toThrow();
    }
  });
});

describe('applyDamage', () => {
  it('retire les dégâts de la vie', () => {
    const c = applyDamage(createCharacter(player, 3), 1);
    expect(c.health).toBe(2);
    expect(c.alive).toBe(true);
  });

  it('accepte les dégâts fractionnaires (Slime : 0.5)', () => {
    expect(applyDamage(createCharacter(player, 1), 0.5).health).toBe(0.5);
  });

  it('tue le personnage à 0 PV sans descendre sous 0', () => {
    const c = applyDamage(createCharacter(player, 2), 5);
    expect(c.health).toBe(0);
    expect(c.alive).toBe(false);
  });

  it("ne modifie pas l'objet d'origine", () => {
    const c = createCharacter(player, 3);
    applyDamage(c, 1);
    expect(c.health).toBe(3);
  });

  it('ignore les dégâts nuls ou négatifs', () => {
    const c = createCharacter(player, 3);
    expect(applyDamage(c, 0)).toBe(c);
    expect(applyDamage(c, -2)).toBe(c);
  });

  it('ignore un personnage déjà mort', () => {
    const dead = applyDamage(createCharacter(player, 1), 1);
    expect(applyDamage(dead, 1)).toBe(dead);
  });

  it('rejette des dégâts NaN au lieu de corrompre la vie', () => {
    expect(() => applyDamage(createCharacter(player, 3), Number.NaN)).toThrow();
  });

  it('tue le personnage avec des dégâts infinis', () => {
    const c = applyDamage(createCharacter(player, 3), Number.POSITIVE_INFINITY);
    expect(c.health).toBe(0);
    expect(c.alive).toBe(false);
  });
});

describe('applyEffect', () => {
  it('soigne sans dépasser maxHealth', () => {
    const hurt = applyDamage(createCharacter(player, 3), 2); // 1 PV
    const healEffect: Effect = { stat: 'health', value: 5 };
    expect(applyEffect(hurt, healEffect).health).toBe(3);
  });

  it('augmente la vitesse de façon cumulative', () => {
    const c = createCharacter(player, 1);
    const boosted = applyEffect(c, { stat: 'speed', value: 0.5 });
    expect(boosted.speed).toBe(1.5);
    expect(applyEffect(boosted, { stat: 'speed', value: 0.5 }).speed).toBe(2);
  });

  it('augmente bombCapacity et bombRange depuis une base absente (0)', () => {
    const c = createCharacter(player, 1);
    const withBomb = applyEffect(c, { stat: 'bombCapacity', value: 1 });
    expect(withBomb.bombCapacity).toBe(1);
    expect(applyEffect(withBomb, { stat: 'bombRange', value: 2 }).bombRange).toBe(2);
  });

  it('cumule le bouclier et ne descend jamais sous 0', () => {
    const c = createCharacter(player, 1);
    const shielded = applyEffect(c, { stat: 'shield', value: 2 });
    expect(shielded.shield).toBe(2);
    expect(applyEffect(shielded, { stat: 'shield', value: -5 }).shield).toBe(0);
  });

  it('ne fait jamais descendre bombCapacity sous 0', () => {
    const c = applyEffect(createCharacter(player, 1), { stat: 'bombCapacity', value: 2 });
    expect(applyEffect(c, { stat: 'bombCapacity', value: -5 }).bombCapacity).toBe(0);
  });

  it('ne fait jamais descendre bombRange sous 0', () => {
    const c = applyEffect(createCharacter(player, 1), { stat: 'bombRange', value: 2 });
    expect(applyEffect(c, { stat: 'bombRange', value: -5 }).bombRange).toBe(0);
  });

  it('débloque une capacité nommée sans toucher aux autres', () => {
    const c = createCharacter(player, 1);
    const kicker = applyEffect(c, { stat: 'ability', value: 'canKickBombs' });
    expect(kicker.abilities).toEqual({ canKickBombs: true });
  });

  it("rejette une valeur du mauvais type pour une stat numérique", () => {
    const c = createCharacter(player, 1);
    expect(() => applyEffect(c, { stat: 'speed', value: 'fast' as unknown as number })).toThrow();
  });

  it('rejette une valeur du mauvais type pour "ability"', () => {
    const c = createCharacter(player, 1);
    expect(() => applyEffect(c, { stat: 'ability', value: 1 })).toThrow();
  });

  it('ignore un personnage déjà mort', () => {
    const dead = applyDamage(createCharacter(player, 1), 1);
    expect(applyEffect(dead, { stat: 'health', value: 1 })).toBe(dead);
  });

  it("ne modifie pas l'objet d'origine", () => {
    const c = createCharacter(player, 1);
    applyEffect(c, { stat: 'speed', value: 1 });
    expect(c.speed).toBe(1);
  });

  it('tue le personnage quand un effet de vie négatif le ramène à 0 PV', () => {
    const c = applyEffect(createCharacter(player, 3), { stat: 'health', value: -5 });
    expect(c.health).toBe(0);
    expect(c.alive).toBe(false);
  });

  it('ne fait pas descendre la vitesse sous 0', () => {
    expect(applyEffect(createCharacter(player, 1), { stat: 'speed', value: -5 }).speed).toBe(0);
  });

  it('rejette une valeur numérique NaN', () => {
    expect(() => applyEffect(createCharacter(player, 1), { stat: 'speed', value: Number.NaN })).toThrow();
  });
});
