import { describe, expect, it } from 'vitest';
import {
  BOMB_DEFAULT_DAMAGE,
  BOMB_DEFAULT_RANGE,
  BOMB_FUSION_TICKS,
  BOMB_MAX_PER_PLAYER,
  EFFECT_DURATIONS,
  EXPLOSION_LIFETIME_TICKS,
  ITEM_DESPAWN_TICKS,
  ITEM_DROP_CHANCE,
  ITEM_DROP_WEIGHTS,
} from '../config';

describe('objects/config — bombes', () => {
  it('utilise la même durée de mèche que le Core (BOMB_FUSION dans core/actions.ts)', () => {
    // Le Core code pour l'instant BOMB_FUSION = 3 en dur ; cette assertion
    // est un filet de sécurité tant que le Core ne lit pas la config.
    expect(BOMB_FUSION_TICKS).toBe(3);
  });

  it('expose des valeurs par défaut valides pour la portée et les dégâts', () => {
    expect(Number.isInteger(BOMB_DEFAULT_RANGE)).toBe(true);
    expect(BOMB_DEFAULT_RANGE).toBeGreaterThanOrEqual(1);
    expect(BOMB_DEFAULT_DAMAGE).toBeGreaterThan(0);
  });

  it('limite les bombes simultanées par joueur (accord #29 avec le Core)', () => {
    expect(Number.isInteger(BOMB_MAX_PER_PLAYER)).toBe(true);
    expect(BOMB_MAX_PER_PLAYER).toBeGreaterThanOrEqual(1);
  });

  it('garde les explosions de la V1 transitoires (un seul tick)', () => {
    expect(EXPLOSION_LIFETIME_TICKS).toBe(1);
  });
});

describe('objects/config — items', () => {
  it('lâche des items avec une probabilité comprise entre 0 et 1', () => {
    expect(ITEM_DROP_CHANCE).toBeGreaterThan(0);
    expect(ITEM_DROP_CHANCE).toBeLessThanOrEqual(1);
  });

  it("laisse les items en place jusqu'au ramassage par défaut (despawn undefined)", () => {
    expect(ITEM_DESPAWN_TICKS).toBeUndefined();
  });

  it("couvre tous les types d'items avec un poids positif", () => {
    const types = ['boost', 'heart'] as const;
    for (const type of types) {
      expect(ITEM_DROP_WEIGHTS[type]).toBeGreaterThan(0);
    }
  });
});

describe('objects/config — effets', () => {
  it('définit une durée positive en ticks pour chaque effet temporaire', () => {
    for (const duration of Object.values(EFFECT_DURATIONS)) {
      expect(Number.isInteger(duration)).toBe(true);
      expect(duration).toBeGreaterThan(0);
    }
  });

  it('garde les boosts de bombe permanents et le soin instantané (pas de durée)', () => {
    // bombCapacity / bombRange : permanents, décision de la revue de #160.
    expect('bombCapacity' in EFFECT_DURATIONS).toBe(false);
    expect('bombRange' in EFFECT_DURATIONS).toBe(false);
    // Le soin est instantané : pas de durée.
    expect('health' in EFFECT_DURATIONS).toBe(false);
  });
});
