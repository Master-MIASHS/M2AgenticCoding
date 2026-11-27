// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { TileType } from '../../../types/Map';
import html from '../objects-visual.html?raw';
import {
  addBomb,
  addItem,
  CELL,
  createPreviewState,
  HEIGHT,
  mountPreview,
  positionFromClick,
  toggleWall,
  WIDTH,
} from '../preview';

const rect = { left: 0, top: 0, width: WIDTH * CELL, height: HEIGHT * CELL };
const settings = { id: 'b1', range: 2, timer: 3 };

describe('positionFromClick', () => {
  it('convertit un clic en case, y compris avec un canevas décalé et redimensionné', () => {
    expect(positionFromClick({ clientX: 3 * CELL + 5, clientY: 2 * CELL + 5 }, rect)).toEqual({
      x: 3,
      y: 2,
    });
    const scaled = { left: 100, top: 50, width: (WIDTH * CELL) / 2, height: (HEIGHT * CELL) / 2 };
    expect(positionFromClick({ clientX: 100 + 3 * 24 + 2, clientY: 50 + 2 * 24 + 2 }, scaled)).toEqual(
      { x: 3, y: 2 },
    );
  });

  it('ignore un clic en dehors de la carte', () => {
    expect(positionFromClick({ clientX: -1, clientY: 10 }, rect)).toBeUndefined();
    expect(positionFromClick({ clientX: WIDTH * CELL + 1, clientY: 10 }, rect)).toBeUndefined();
  });
});

describe('actions de la page', () => {
  it('ne pose pas de bombe sur un mur, indestructible ou destructible', () => {
    const state = createPreviewState();
    // (3, 3) est une case intérieure : la carte « random » y a pu poser un mur
    // cassable (#114) — on épingule la case pour garder le test déterministe.
    state.map.tiles[3][3] = TileType.FLOOR;
    const walled = toggleWall(state, { x: 3, y: 3 });

    expect(addBomb(state, { x: 0, y: 0 }, settings)).toBe(state);
    expect(addBomb(walled, { x: 3, y: 3 }, settings)).toBe(walled);
  });

  it('pose une seule bombe par case, sur le sol ou un point de départ', () => {
    const state = addBomb(createPreviewState(), { x: 1, y: 1 }, settings);

    expect(state.bombs).toHaveLength(1);
    expect(addBomb(state, { x: 1, y: 1 }, { ...settings, id: 'b2' })).toBe(state);
  });

  it('ajoute puis retire un mur destructible, sans toucher aux murs indestructibles', () => {
    const state = createPreviewState();
    state.map.tiles[3][3] = TileType.FLOOR; // épinglé : la carte « random » y a pu poser un mur (#114)
    const walled = toggleWall(state, { x: 3, y: 3 });

    expect(walled.map.tiles[3][3]).toBe(TileType.WALL_DESTRUCTIBLE);
    expect(toggleWall(walled, { x: 3, y: 3 }).map.tiles[3][3]).toBe(TileType.FLOOR);
    expect(toggleWall(state, { x: 0, y: 0 })).toBe(state);
  });

  it('pose un item du catalogue, pas sur un mur', () => {
    const state = createPreviewState();
    state.map.tiles[3][3] = TileType.FLOOR; // épinglé : la carte « random » y a pu poser un mur (#114)

    expect(addItem(state, { x: 3, y: 3 }, 'i1').items?.[0].effect.stat).toBe('bombRange');
    expect(addItem(state, { x: 0, y: 0 }, 'i1')).toBe(state);
  });
});

describe('mountPreview', () => {
  // (1, 1) et (9, 1) sont des coins de spawn : toujours SPAWN (exclus du
  // scatter de la carte « random », #114), donc toujours cliquables — les
  // tests restent déterministes quel que soit le tirage de la carte.
  let canvas: HTMLCanvasElement;

  const clickCell = (x: number, y: number) =>
    canvas.dispatchEvent(
      new MouseEvent('click', { clientX: x * CELL + 5, clientY: y * CELL + 5, bubbles: true }),
    );
  const press = (id: string) => (document.getElementById(id) as HTMLButtonElement).click();
  const status = () => document.getElementById('status')?.textContent ?? '';
  const objects = () =>
    [...document.querySelectorAll('#objects li')].map((li) => li.textContent ?? '');

  beforeEach(() => {
    const body = html.slice(html.indexOf('<body>') + 6, html.indexOf('</body>'));
    document.body.innerHTML = body.replace(/<script[\s\S]*?<\/script>/g, '');
    canvas = document.getElementById('board') as HTMLCanvasElement;
    canvas.getContext = () => null;
    canvas.getBoundingClientRect = () => rect as DOMRect;
    mountPreview(document);
  });

  it('pose une bombe sur la case cliquée', () => {
    clickCell(1, 1);

    expect(objects()).toHaveLength(1);
    expect(objects()[0]).toContain('en (1, 1)');
  });

  it('« Tick suivant » fait décompter puis exploser la bombe avec le Core', () => {
    clickCell(1, 1);
    press('tick');
    expect(status()).toContain('Tick 1');
    expect(objects()[0]).toContain('explose dans 2 tick(s)');

    press('tick');
    press('tick');

    expect(status()).toContain('0 bombe(s), 1 explosion(s)');
    expect(objects()[0]).toContain('Explosion en (1, 1)');
  });

  it('« Réinitialiser » vide la partie', () => {
    clickCell(1, 1);
    press('tick');
    press('reset');

    expect(status()).toContain('Tick 0 — 0 bombe(s)');
    expect(objects()).toEqual([]);
  });

  it('suit le mode de clic choisi', () => {
    (document.getElementById('mode') as HTMLSelectElement).value = 'item';
    clickCell(9, 1);

    expect(objects()[0]).toContain('Item boost en (9, 1)');
  });
});
