import { describe, expect, it } from 'vitest';
import { ENEMY_CONFIGS } from '../enemyConfig';

describe('ENEMY_CONFIGS', () => {
  it('contient exactement les 6 ennemis retenus', () => {
    expect(Object.keys(ENEMY_CONFIGS).sort()).toEqual(
      ['bomber', 'gardien', 'ghost', 'slime', 'sprinter', 'tracker'],
    );
  });

  it('a une clé cohérente avec enemyType', () => {
    for (const [key, cfg] of Object.entries(ENEMY_CONFIGS)) {
      expect(cfg.enemyType).toBe(key);
    }
  });

  it('donne bombCapacity/bombRange/bombDamage uniquement aux poseurs de bombes', () => {
    for (const cfg of Object.values(ENEMY_CONFIGS)) {
      const hasBombStats =
        cfg.bombCapacity !== undefined && cfg.bombRange !== undefined && cfg.bombDamage !== undefined;
      expect(hasBombStats).toBe(!!cfg.abilities.canPlaceBomb);
    }
  });

  it('ne donne bombCapacity/bombDamage/bombRange à aucun ennemi sans capacité de poser des bombes', () => {
    for (const cfg of Object.values(ENEMY_CONFIGS)) {
      if (!cfg.abilities.canPlaceBomb) {
        expect(cfg.bombCapacity).toBeUndefined();
        expect(cfg.bombDamage).toBeUndefined();
        expect(cfg.bombRange).toBeUndefined();
      }
    }
  });
});
