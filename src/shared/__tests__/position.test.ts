import { describe, expect, it } from 'vitest';
import { samePosition } from '../position';

describe('samePosition', () => {
  it('vrai pour deux positions identiques', () => {
    expect(samePosition({ x: 2, y: 3 }, { x: 2, y: 3 })).toBe(true);
  });

  it('faux si seule la ligne diffère (même colonne)', () => {
    expect(samePosition({ x: 2, y: 3 }, { x: 2, y: 4 })).toBe(false);
  });

  it('faux si seule la colonne diffère (même ligne)', () => {
    expect(samePosition({ x: 2, y: 3 }, { x: 5, y: 3 })).toBe(false);
  });
});
