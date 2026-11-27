import type { Bomb } from '../../types/Bomb';
import type { GameState } from '../../types/GameState';
import type { Item } from '../../types/Item';
import { TileType, type GameMap } from '../../types/Map';
import type { Position } from '../../types/Position';
import { tick } from '../core/actions';
import { createInitialState } from '../core/state';
import { addBorderWalls, createEmptyMap, findSpawnPoints, setTile } from '../generation/grid';
import { createBoostItem } from './items';
import { describeCells, listObjects, VIEW_COLORS } from './objectsView';

/**
 * Logique de la page d'aperçu Bombs / Objects (voir objects-visual.html et
 * README.md) : outil de vérification hors jeu, qui dessine le GameState sur un
 * canevas et fait avancer la partie avec le vrai `tick` du Core.
 */
export const CELL = 48;
export const WIDTH = 11;
export const HEIGHT = 9;

/**
 * Carte fixe de la page d'aperçu : un plateau vide entouré de murs, avec un spawn
 * dans chaque coin. Fixe exprès, pour que les objets testés tombent toujours au même
 * endroit (une carte générée change à chaque appel depuis #114).
 */
function createPreviewMap(): GameMap {
  const map = createEmptyMap(WIDTH, HEIGHT);
  addBorderWalls(map.tiles, WIDTH, HEIGHT);
  for (const [x, y] of [[1, 1], [WIDTH - 2, 1], [1, HEIGHT - 2], [WIDTH - 2, HEIGHT - 2]]) {
    setTile(map.tiles, { x, y }, TileType.SPAWN);
  }
  map.spawnPoints = findSpawnPoints(map.tiles);
  return map;
}

export function createPreviewState(): GameState {
  return { ...createInitialState(createPreviewMap(), []), items: [] };
}

/** Case de la carte sous un clic, ou `undefined` si le clic est en dehors. */
export function positionFromClick(
  point: { clientX: number; clientY: number },
  rect: { left: number; top: number; width: number; height: number },
): Position | undefined {
  const x = Math.floor(((point.clientX - rect.left) / rect.width) * WIDTH);
  const y = Math.floor(((point.clientY - rect.top) / rect.height) * HEIGHT);
  return x >= 0 && y >= 0 && x < WIDTH && y < HEIGHT ? { x, y } : undefined;
}

/** Case libre où l'on peut poser quelque chose : sol ou point de départ. */
function isOpen(state: GameState, position: Position): boolean {
  const tile = state.map.tiles[position.y]?.[position.x];
  return tile === TileType.FLOOR || tile === TileType.SPAWN;
}

const isAt = (position: Position) => (thing: { position: Position }) =>
  thing.position.x === position.x && thing.position.y === position.y;

/** Pose une bombe sur une case libre, sans bombe (comme le Core : jamais sur un mur). */
export function addBomb(
  state: GameState,
  position: Position,
  { id, range, timer }: Pick<Bomb, 'id' | 'range' | 'timer'>,
): GameState {
  if (!isOpen(state, position) || state.bombs.some(isAt(position))) {
    return state;
  }
  const bomb: Bomb = { id, ownerId: 'apercu', position, range, timer };
  return { ...state, bombs: [...state.bombs, bomb] };
}

/** Ajoute ou retire un mur destructible sur le sol. */
export function toggleWall(state: GameState, position: Position): GameState {
  const tile = state.map.tiles[position.y]?.[position.x];
  if (
    (tile !== TileType.FLOOR && tile !== TileType.WALL_DESTRUCTIBLE) ||
    state.bombs.some(isAt(position))
  ) {
    return state;
  }
  const tiles = state.map.tiles.map((row) => [...row]);
  tiles[position.y][position.x] =
    tile === TileType.FLOOR ? TileType.WALL_DESTRUCTIBLE : TileType.FLOOR;
  return { ...state, map: { ...state.map, tiles } };
}

/** Pose un bonus « portée » du catalogue sur une case libre, sans item. */
export function addItem(state: GameState, position: Position, id: string): GameState {
  const items: Item[] = state.items ?? [];
  if (!isOpen(state, position) || items.some(isAt(position))) {
    return state;
  }
  return { ...state, items: [...items, createBoostItem(id, position, 'range_up')] };
}

function element<T extends HTMLElement>(root: Document, id: string): T {
  const found = root.getElementById(id);
  if (!found) {
    throw new Error(`Élément #${id} introuvable`);
  }
  return found as T;
}

/** Branche la page (canevas, boutons, liste des objets) sur le document donné. */
export function mountPreview(root: Document): void {
  const canvas = element<HTMLCanvasElement>(root, 'board');
  const modeSelect = element<HTMLSelectElement>(root, 'mode');
  const rangeInput = element<HTMLInputElement>(root, 'range');
  const timerInput = element<HTMLInputElement>(root, 'timer');
  const objectsList = element<HTMLUListElement>(root, 'objects');
  const statusLine = element<HTMLElement>(root, 'status');
  const legend = element<HTMLElement>(root, 'legend');

  canvas.width = WIDTH * CELL;
  canvas.height = HEIGHT * CELL;
  // Sans canevas 2D (tests), la page fonctionne : seule l'image n'est pas dessinée.
  const context = canvas.getContext('2d');

  let state = createPreviewState();
  let nextId = 0;

  function draw(): void {
    if (context) {
      paint(context, state);
    }
    objectsList.replaceChildren(
      ...listObjects(state).map((line) => {
        const li = root.createElement('li');
        li.textContent = line;
        return li;
      }),
    );
    statusLine.textContent = `Tick ${state.tick ?? 0} — ${state.bombs.length} bombe(s), ${state.explosions.length} explosion(s)`;
  }

  const entries: [string, string][] = [
    [VIEW_COLORS.wall, 'Mur indestructible (bleu)'],
    [VIEW_COLORS.wallDestructible, 'Mur destructible'],
    [VIEW_COLORS.floor, 'Sol'],
    [VIEW_COLORS.spawn, 'Point de départ'],
    [VIEW_COLORS.bomb, 'Bombe (le chiffre est son timer)'],
    [VIEW_COLORS.explosion, 'Case touchée par une explosion (ce tick)'],
    [VIEW_COLORS.item, 'Item'],
  ];
  legend.replaceChildren(
    ...entries.flatMap(([color, label]) => {
      const swatch = root.createElement('div');
      swatch.className = 'swatch';
      swatch.style.background = color;
      const text = root.createElement('div');
      text.textContent = label;
      return [swatch, text];
    }),
  );

  canvas.addEventListener('click', (event) => {
    const position = positionFromClick(event, canvas.getBoundingClientRect());
    if (!position) {
      return;
    }
    nextId += 1;
    if (modeSelect.value === 'wall') {
      state = toggleWall(state, position);
    } else if (modeSelect.value === 'item') {
      state = addItem(state, position, `item-${nextId}`);
    } else {
      state = addBomb(state, position, {
        id: `apercu-${nextId}`,
        range: Math.max(1, Number(rangeInput.value) || 3),
        timer: Math.max(1, Number(timerInput.value) || 3),
      });
    }
    draw();
  });

  element<HTMLButtonElement>(root, 'tick').addEventListener('click', () => {
    state = tick(state);
    draw();
  });

  element<HTMLButtonElement>(root, 'reset').addEventListener('click', () => {
    state = createPreviewState();
    nextId = 0;
    draw();
  });

  draw();
}

function paint(ctx: CanvasRenderingContext2D, state: GameState): void {
  ctx.clearRect(0, 0, WIDTH * CELL, HEIGHT * CELL);
  for (const row of describeCells(state)) {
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
}
