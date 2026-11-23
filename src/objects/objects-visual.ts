import type { Bomb } from '../../types/Bomb';
import type { GameState } from '../../types/GameState';
import type { Item } from '../../types/Item';
import { TileType } from '../../types/Map';
import type { Position } from '../../types/Position';
import { tick } from '../core/actions';
import { generateMap } from '../generation/generateMap';
import { describeCells, listObjects, VIEW_COLORS } from './objectsView';

/**
 * Page d'aperçu Bombs / Objects (voir objects-visual.html) : outil de
 * vérification hors jeu, qui dessine le GameState sur un canevas et fait
 * avancer la partie avec le vrai `tick` du Core.
 */
const CELL = 48;
const WIDTH = 11;
const HEIGHT = 9;

function element<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) {
    throw new Error(`Élément #${id} introuvable`);
  }
  return found as T;
}

const canvas = element<HTMLCanvasElement>('board');
const modeSelect = element<HTMLSelectElement>('mode');
const rangeInput = element<HTMLInputElement>('range');
const timerInput = element<HTMLInputElement>('timer');
const objectsList = element<HTMLUListElement>('objects');
const statusLine = element<HTMLElement>('status');
const legend = element<HTMLElement>('legend');

canvas.width = WIDTH * CELL;
canvas.height = HEIGHT * CELL;
const context = canvas.getContext('2d');
if (!context) {
  throw new Error('Canevas 2D indisponible');
}
const ctx = context;

function createState(): GameState {
  return {
    map: generateMap({ width: WIDTH, height: HEIGHT }),
    players: [],
    bombs: [],
    explosions: [],
    items: [],
    status: 'playing',
  };
}

let state = createState();
let ticks = 0;
let nextId = 0;

function positionFromEvent(event: MouseEvent): Position {
  const rect = canvas.getBoundingClientRect();
  return {
    x: Math.floor(((event.clientX - rect.left) / rect.width) * WIDTH),
    y: Math.floor(((event.clientY - rect.top) / rect.height) * HEIGHT),
  };
}

function placeBomb(position: Position): void {
  const range = Math.max(1, Number(rangeInput.value) || 3);
  const timer = Math.max(1, Number(timerInput.value) || 3);
  if (state.bombs.some((b) => b.position.x === position.x && b.position.y === position.y)) {
    return;
  }
  nextId += 1;
  const bomb: Bomb = { id: `apercu-${nextId}`, ownerId: 'apercu', position, range, timer, damage: 1 };
  state = { ...state, bombs: [...state.bombs, bomb] };
}

function toggleWall(position: Position): void {
  const tile = state.map.tiles[position.y]?.[position.x];
  if (tile !== TileType.FLOOR && tile !== TileType.WALL_DESTRUCTIBLE) {
    return;
  }
  const tiles = state.map.tiles.map((row) => [...row]);
  tiles[position.y][position.x] = tile === TileType.FLOOR ? TileType.WALL_DESTRUCTIBLE : TileType.FLOOR;
  state = { ...state, map: { ...state.map, tiles } };
}

function placeItem(position: Position): void {
  const tile = state.map.tiles[position.y]?.[position.x];
  if (tile !== TileType.FLOOR && tile !== TileType.SPAWN) {
    return;
  }
  nextId += 1;
  const item: Item = {
    id: `item-${nextId}`,
    position,
    itemType: 'boost',
    effect: { stat: 'bombRange', value: 1 },
  };
  state = { ...state, items: [...(state.items ?? []), item] };
}

function draw(): void {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const grid = describeCells(state);
  for (const row of grid) {
    for (const cell of row) {
      const px = cell.position.x * CELL;
      const py = cell.position.y * CELL;
      ctx.fillStyle = VIEW_COLORS[cell.ground];
      ctx.fillRect(px, py, CELL, CELL);
      if (cell.exploding) {
        ctx.fillStyle = VIEW_COLORS.explosion;
        ctx.fillRect(px + 4, py + 4, CELL - 8, CELL - 8);
      }
      if (cell.item) {
        ctx.fillStyle = VIEW_COLORS.item;
        ctx.fillRect(px + 14, py + 14, CELL - 28, CELL - 28);
      }
      if (cell.bomb) {
        ctx.fillStyle = VIEW_COLORS.bomb;
        ctx.beginPath();
        ctx.arc(px + CELL / 2, py + CELL / 2, CELL / 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 16px system-ui';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(cell.bomb.timer), px + CELL / 2, py + CELL / 2);
      }
      ctx.strokeStyle = 'rgba(17, 24, 39, 0.25)';
      ctx.strokeRect(px, py, CELL, CELL);
    }
  }

  objectsList.replaceChildren(
    ...listObjects(state).map((line) => {
      const li = document.createElement('li');
      li.textContent = line;
      return li;
    }),
  );
  statusLine.textContent = `Tick ${ticks} — ${state.bombs.length} bombe(s), ${state.explosions.length} explosion(s)`;
}

function drawLegend(): void {
  const entries: [string, string][] = [
    [VIEW_COLORS.wall, 'Mur indestructible (bleu)'],
    [VIEW_COLORS.wallDestructible, 'Mur destructible'],
    [VIEW_COLORS.floor, 'Sol'],
    [VIEW_COLORS.spawn, 'Point de départ'],
    [VIEW_COLORS.bomb, 'Bombe (le chiffre est son timer)'],
    [VIEW_COLORS.explosion, 'Case touchée par une explosion (ce tick)'],
    [VIEW_COLORS.item, 'Item'],
  ];
  for (const [color, label] of entries) {
    const swatch = document.createElement('div');
    swatch.className = 'swatch';
    swatch.style.background = color;
    const text = document.createElement('div');
    text.textContent = label;
    legend.append(swatch, text);
  }
}

canvas.addEventListener('click', (event) => {
  const position = positionFromEvent(event);
  if (position.x < 0 || position.y < 0 || position.x >= WIDTH || position.y >= HEIGHT) {
    return;
  }
  const mode = modeSelect.value;
  if (mode === 'bomb') placeBomb(position);
  else if (mode === 'wall') toggleWall(position);
  else placeItem(position);
  draw();
});

element<HTMLButtonElement>('tick').addEventListener('click', () => {
  state = tick(state);
  ticks += 1;
  draw();
});

element<HTMLButtonElement>('reset').addEventListener('click', () => {
  state = createState();
  ticks = 0;
  nextId = 0;
  draw();
});

drawLegend();
draw();
