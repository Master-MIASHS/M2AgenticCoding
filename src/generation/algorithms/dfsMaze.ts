/**
 * Générateur de labyrinthe par DFS (recursive backtracking itératif).
 *
 * Produit un labyrinthe à couloirs : chaque case est soit un mur
 * (WALL_DESTRUCTIBLE), soit un couloir (FLOOR). Le labyrinthe est
 * parfaitement connexe : il existe un chemin entre n'importe quelle
 * case de couloir et n'importe quelle autre.
 *
 * Fonctionne sur une grille de taille impaire (les murs occupent les
 * positions paires, les couloirs les positions impaires). Si la grille
 * est paire, la dernière ligne/colonne est laissée en FLOOR.
 *
 * Périmètre Generation/Maps — zéro dépendance Phaser/Svelte.
 */

import { TileType, type Tile } from '../../../types/Map';
import { isInBounds } from '../grid';
import type { Rng } from '../rng';

/** Directions de déplacement sur la grille de cellules (pas de cases). */
const DIRECTIONS = [
  { dx: 0, dy: -1 }, // haut
  { dx: 1, dy: 0 },  // droite
  { dx: 0, dy: 1 },  // bas
  { dx: -1, dy: 0 }, // gauche
] as const;

/**
 * Génère un labyrinthe dans la grille `tiles` (mutée en place).
 *
 * @param tiles   Grille à remplir (doit avoir été initialisée en FLOOR).
 * @param width   Nombre de colonnes.
 * @param height  Nombre de lignes.
 * @param rng     PRNG seedé (createRng).
 */
export function generateDfsMaze(
  tiles: Tile[][],
  width: number,
  height: number,
  rng: Rng,
): void {
  // Tout commence en WALL_DESTRUCTIBLE (le labyrinthe est un labyrinthe
  // de murs cassants — le joueur peut tout détruire).
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      tiles[y][x] = TileType.WALL_DESTRUCTIBLE;
    }
  }

  // Le DFS se fait sur la grille de "cellules" : chaque cellule correspond
  // à une case impaire de la grille. Les murs entre cellules sont les cases
  // paires adjacentes.
  //
  // Grille de cellules : cols = floor(width / 2), rows = floor(height / 2)
  const cols = Math.floor(width / 2);
  const rows = Math.floor(height / 2);
  if (cols < 1 || rows < 1) return; // grille trop petite

  // visited[cellY][cellX] — a cette cellule été visitée ?
  const visited: boolean[][] = Array.from({ length: rows }, () =>
    new Array<boolean>(cols).fill(false),
  );

  // Pile de DFS : [cellX, cellY]
  const stack: Array<[number, number]> = [[0, 0]];
  visited[0][0] = true;
  // La cellule de départ devient un couloir.
  tiles[1][1] = TileType.FLOOR;

  while (stack.length > 0) {
    const [cx, cy] = stack[stack.length - 1];

    // Collecte les voisins cellules non visités.
    const neighbors: Array<{ nx: number; ny: number; dx: number; dy: number }> = [];
    for (const { dx, dy } of DIRECTIONS) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx >= 0 && nx < cols && ny >= 0 && ny < rows && !visited[ny][nx]) {
        neighbors.push({ nx, ny, dx, dy });
      }
    }

    if (neighbors.length === 0) {
      // Impasse : on recule.
      stack.pop();
      continue;
    }

    // Choisit un voisin aléatoirement.
    const idx = Math.floor(rng() * neighbors.length);
    const { nx, ny, dx, dy } = neighbors[idx];

    // Creuse le mur entre (cx, cy) et (nx, ny).
    // Position du mur dans la grille : entre les deux cellules.
    // Cellule (cx, cy) → case grille (2*cx+1, 2*cy+1)
    // Mur entre les deux → case grille (2*cx+1+dx, 2*cy+1+dy)
    const wallX = 2 * cx + 1 + dx;
    const wallY = 2 * cy + 1 + dy;
    if (isInBounds({ x: wallX, y: wallY }, width, height)) {
      tiles[wallY][wallX] = TileType.FLOOR;
    }

    // La nouvelle cellule devient un couloir.
    const cellX = 2 * nx + 1;
    const cellY = 2 * ny + 1;
    if (isInBounds({ x: cellX, y: cellY }, width, height)) {
      tiles[cellY][cellX] = TileType.FLOOR;
    }

    visited[ny][nx] = true;
    stack.push([nx, ny]);
  }
}
