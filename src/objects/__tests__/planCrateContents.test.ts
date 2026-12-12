import { describe, expect, it } from 'vitest';
import type { GameMap } from '../../../types/Map';
import { TileType } from '../../../types/Map';
import { createEmptyMap } from '../../generation/grid';
import { generateMap } from '../../generation/generateMap';
import { TRAP_CRATE_RATIO } from '../config';
import { dropGuaranteedItem, planCrateContents } from '../itemDrop';

/** Carte 9×9 dont toutes les cases sont des caisses, départs aux coins. */
function crateMap(): GameMap {
  const map = createEmptyMap(9, 9);
  map.tiles = map.tiles.map((row) => row.map(() => TileType.WALL_DESTRUCTIBLE));
  map.spawnPoints = [{ x: 0, y: 0 }, { x: 8, y: 8 }];
  for (const { x, y } of map.spawnPoints) map.tiles[y][x] = TileType.SPAWN;
  return map;
}

const entries = (plan: Record<string, string>, kind: string) =>
  Object.entries(plan).filter(([, value]) => value === kind).map(([key]) => key);

describe('planCrateContents', () => {
  it('place une caisse « item » garantie sur la caisse la plus proche du centre', () => {
    const plan = planCrateContents(crateMap(), 1);
    expect(entries(plan, 'item')).toEqual(['4,4']);
  });

  it('départage à égalité de distance par ordre de lecture (ligne puis colonne)', () => {
    const map = crateMap();
    map.tiles[4][4] = TileType.FLOOR;
    expect(entries(planCrateContents(map, 1), 'item')).toEqual(['4,3']);
  });

  it('piège TRAP_CRATE_RATIO des caisses, jamais au contact d’un départ ni sur la caisse item', () => {
    const map = crateMap();
    const crates = map.tiles.flat().filter((tile) => tile === TileType.WALL_DESTRUCTIBLE).length;
    const plan = planCrateContents(map, 42);
    const traps = entries(plan, 'trap');
    expect(traps).toHaveLength(Math.round(crates * TRAP_CRATE_RATIO));
    for (const key of traps) {
      const [x, y] = key.split(',').map(Number);
      expect(map.tiles[y][x]).toBe(TileType.WALL_DESTRUCTIBLE);
      for (const start of map.spawnPoints) {
        expect(Math.max(Math.abs(start.x - x), Math.abs(start.y - y))).toBeGreaterThan(1);
      }
    }
    expect(traps).not.toContain('4,4');
  });

  it('est déterministe pour une même graine, et varie avec la graine', () => {
    const map = crateMap();
    expect(planCrateContents(map, 7)).toEqual(planCrateContents(map, 7));
    expect(planCrateContents(map, 7)).not.toEqual(planCrateContents(map, 8));
  });

  it('accepte une proportion et des départs explicites', () => {
    const map = crateMap();
    expect(entries(planCrateContents(map, 3, { trapRatio: 0 }), 'trap')).toEqual([]);
    const plan = planCrateContents(map, 3, { trapRatio: 1, playerStarts: [{ x: 4, y: 0 }] });
    const traps = entries(plan, 'trap');
    expect(traps).not.toContain('3,1');
    expect(traps).toContain('0,1');
  });

  it('ne produit rien sur une carte sans caisse', () => {
    expect(planCrateContents(createEmptyMap(5, 5), 1)).toEqual({});
  });

  it('fonctionne sur une vraie carte générée', () => {
    const map = generateMap({ width: 15, height: 13, difficulty: 'random', seed: 5 });
    const plan = planCrateContents(map, 5);
    expect(entries(plan, 'item')).toHaveLength(1);
    for (const key of Object.keys(plan)) {
      const [x, y] = key.split(',').map(Number);
      expect(map.tiles[y][x]).toBe(TileType.WALL_DESTRUCTIBLE);
    }
  });
});

describe('dropGuaranteedItem', () => {
  it('lâche toujours un objet, même quand le tirage normal échouerait', () => {
    const item = dropGuaranteedItem('id', { x: 1, y: 2 }, () => 0.99);
    expect(item.id).toBe('id');
    expect(item.position).toEqual({ x: 1, y: 2 });
  });
});
