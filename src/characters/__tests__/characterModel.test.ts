import { describe, expect, it } from 'vitest';
import type { Player } from '../../../types/Player';
import { applyDamage, createCharacter } from '../characterModel';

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
});
