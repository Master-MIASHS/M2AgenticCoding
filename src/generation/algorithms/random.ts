import type { GameMap, Tile } from '../../../types/Map';
import { TileType } from '../../../types/Map';
import type { Position } from '../../../types/Position';
import type { Rng } from '../rng';
import { createRng } from '../rng';
import {
  createEmptyMap,
  setTile,
  addBorderWalls,
  findSpawnPoints,
  isMapFullyAccessible,
  scatterDestructibleWalls,
} from '../grid';

export interface RandomAlgorithmOptions {
  width: number;
  height: number;
  rng?: Rng;
}

/** Nombre de spawns toujours placés, comme pour les trois autres algorithmes. */
const SPAWN_COUNT = 4;

/** Proportion de cases intérieures transformées en mur cassable. */
const DESTRUCTIBLE_WALL_RATIO = 0.18;

/** Sécurité : au cas où le tirage aléatoire isole un spawn, on retire. */
const MAX_ATTEMPTS = 50;

/**
 * En dessous de cette taille, les 4 coins intérieurs calculés par
 * getSpawnCorners() ne sont plus distincts (ex: en 3x3, les 4 coins
 * retombent tous sur la même case (1,1)) : on obtiendrait alors moins de
 * 4 spawns réels, en violation du contrat commun. Repéré en review par
 * Ayoub sur la PR #114.
 */
const MIN_DIMENSION = 4;

/**
 * Mode "Aléatoire" : murs cassables dispersés au hasard sur les cases
 * intérieures, sans aucune structure imposée — contrairement aux trois
 * autres algorithmes (grotte pour l'automate cellulaire, labyrinthe
 * ramifié pour Prim, couloirs sinueux pour le DFS), ici il n'y a pas de
 * forme caractéristique : c'est volontairement du bruit.
 *
 * Respecte le contrat commun de l'équipe :
 *   (opts: { width, height, rng? }) => GameMap
 * avec toujours exactement 4 spawns, toujours mutuellement accessibles.
 *
 * Comme le placement est aléatoire, rien ne garantit l'accessibilité du
 * premier coup : on retire donc (avec le même rng, qui continue sa suite
 * déterministe) jusqu'à obtenir une carte valide. Avec un ratio de murs
 * aussi bas, quelques essais suffisent presque toujours.
 */
export function generateRandomMap({ width, height, rng }: RandomAlgorithmOptions): GameMap {
  // Number.isInteger() rejette à la fois les décimaux (4.5), NaN et
  // Infinity/-Infinity en un seul test — les trois cas signalés par Ayoub
  // qui passaient à travers une simple comparaison "< MIN_DIMENSION"
  // (Infinity en particulier provoquait une boucle infinie dans les boucles
  // for des fonctions de grille, qui itèrent tant que x < width).
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < MIN_DIMENSION ||
    height < MIN_DIMENSION
  ) {
    throw new Error(
      `generateRandomMap: dimensions invalides (${width}x${height}) — width et height doivent être des entiers finis d'au moins ${MIN_DIMENSION}`
    );
  }

  const random: Rng = rng ?? createRng(Date.now());
  const corners = getSpawnCorners(width, height);

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const map = createEmptyMap(width, height);
    addBorderWalls(map.tiles, width, height);
    // Ratio plus élevé que le passage commun de generateMap() (voir grid.ts) :
    // le bruit dense de murs cassables fait partie de l'identité du mode
    // "Aléatoire", contrairement aux autres algos qui n'en placent pas eux-mêmes.
    scatterDestructibleWalls(map.tiles, width, height, corners, random, DESTRUCTIBLE_WALL_RATIO);
    placeSpawns(map.tiles, corners);
    map.spawnPoints = findSpawnPoints(map.tiles);

    if (isMapFullyAccessible(map.tiles, map.spawnPoints)) {
      return map;
    }
  }

  throw new Error(
    `generateRandomMap: impossible d'obtenir une carte ${width}x${height} avec ${SPAWN_COUNT} spawns accessibles après ${MAX_ATTEMPTS} essais`
  );
}

/**
 * Les 4 coins intérieurs, juste à l'intérieur du mur de bordure.
 * Distincts entre eux uniquement si width >= MIN_DIMENSION et
 * height >= MIN_DIMENSION (vérifié par l'appelant).
 */
function getSpawnCorners(width: number, height: number): Position[] {
  return [
    { x: 1, y: 1 },
    { x: width - 2, y: 1 },
    { x: 1, y: height - 2 },
    { x: width - 2, y: height - 2 },
  ];
}

function placeSpawns(tiles: Tile[][], corners: Position[]): void {
  for (const corner of corners) {
    setTile(tiles, corner, TileType.SPAWN);
  }
}
