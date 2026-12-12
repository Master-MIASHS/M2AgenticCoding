import { describe, expect, it } from 'vitest';
import type { Effect } from '../../../types/Effect';
import type { Item } from '../../../types/Item';
import { collectItems, createBoostItem, createHeartItem } from '../items';

interface Target {
  id: string;
  position: { x: number; y: number };
  applied: Effect[];
}

const target = (): Target => ({ id: 'p1', position: { x: 2, y: 2 }, applied: [] });
const record = (t: Target, effect: Effect): Target => ({ ...t, applied: [...t.applied, effect] });

describe('collectItems', () => {
  it('ramasse l’item de la case et garde les autres', () => {
    const here = createBoostItem('a', { x: 2, y: 2 }, 'range_up');
    const there = createBoostItem('b', { x: 3, y: 2 }, 'bomb_up');

    const result = collectItems([here, there], target(), record);

    expect(result.items).toEqual([there]);
    expect(result.target.applied).toEqual([here.effect]);
  });

  it('applique dans l’ordre tous les items d’une même case', () => {
    const first = createBoostItem('a', { x: 2, y: 2 }, 'range_up');
    const second = createHeartItem('b', { x: 2, y: 2 }, 1);

    const result = collectItems([first, second], target(), record);

    expect(result.items).toEqual([]);
    expect(result.target.applied).toEqual([first.effect, second.effect]);
  });

  it('ne change rien quand aucun item n’est sur la case', () => {
    const items: Item[] = [createBoostItem('a', { x: 0, y: 0 }, 'shield')];
    const player = target();

    const result = collectItems(items, player, record);

    expect(result.target).toBe(player);
    expect(result.items).toEqual(items);
  });

  it('ne modifie pas la liste reçue', () => {
    const items = [createBoostItem('a', { x: 2, y: 2 }, 'range_up')];

    collectItems(items, target(), record);

    expect(items).toHaveLength(1);
  });
});
