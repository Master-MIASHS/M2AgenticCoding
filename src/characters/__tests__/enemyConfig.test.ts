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

  it('définit les 3 stats de bombe pour les poseurs de bombes, aucune pour les autres', () => {
    for (const cfg of Object.values(ENEMY_CONFIGS)) {
      const bombStats = [cfg.bombCapacity, cfg.bombRange, cfg.bombDamage];
      if (cfg.abilities.canPlaceBomb) {
        bombStats.forEach((stat) => expect(stat).toBeDefined());
      } else {
        bombStats.forEach((stat) => expect(stat).toBeUndefined());
      }
    }
  });

  it('dissocie les dégâts de contact du Bomber de ceux de sa bombe', () => {
    const { bomber } = ENEMY_CONFIGS;
    expect(bomber.damage).toBe(0);
    expect(bomber.bombDamage).toBe(1);
  });

  it('ne donne un bouclier qu\'au Gardien', () => {
    for (const cfg of Object.values(ENEMY_CONFIGS)) {
      if (cfg.enemyType === 'gardien') {
        expect(cfg.shield).toEqual({ hp: 2, regenSeconds: [5, 8] });
      } else {
        expect(cfg.shield).toBeUndefined();
      }
    }
  });

  it('donne au Tracker la capacité de traquer le joueur, sans bombe', () => {
    const { tracker } = ENEMY_CONFIGS;
    expect(tracker.abilities).toEqual({ canTrackPlayer: true });
    expect(tracker.bombCapacity).toBeUndefined();
  });

  it('aligne le Gardien sur la table de design #15 (vitesse 0.75, PV 2)', () => {
    const { gardien } = ENEMY_CONFIGS;
    expect(gardien.speed).toBe(0.75);
    expect(gardien.health).toBe(2);
  });

  it("n'utilise plus les champs supprimés (attackRange, size, canSummonSlimes)", () => {
    for (const cfg of Object.values(ENEMY_CONFIGS)) {
      expect(cfg).not.toHaveProperty('attackRange');
      expect(cfg).not.toHaveProperty('size');
      expect(cfg.abilities).not.toHaveProperty('canSummonSlimes');
    }
  });

  it('aligne le Ghost sur la table de design #15 (vitesse 0.5, discussion #103)', () => {
    const { ghost } = ENEMY_CONFIGS;
    expect(ghost.speed).toBe(0.5);
  });
});
