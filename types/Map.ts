import type { Position } from './Position';

/**
 * Types de case possibles sur la grille.
 * Volontairement une simple énumération de chaînes : on peut en ajouter
 * d'autres plus tard (ITEM, DOOR, SWITCH...) sans casser ce qui existe déjà
 * chez les autres équipes, tant qu'on ne retire ni ne renomme les valeurs
 * existantes.
 */
export enum TileType {
  FLOOR = 'FLOOR',
  WALL = 'WALL',                       // mur indestructible
  WALL_DESTRUCTIBLE = 'WALL_DESTRUCTIBLE',
  SPAWN = 'SPAWN',
}

export type Tile = TileType;

/**
 * Carte complète du jeu — la "grille" que toutes les équipes consomment.
 *
 * - width / height : taille de la carte, en nombre de cases.
 * - tiles : la grille elle-même. tiles[y][x] donne la case à la colonne x,
 *   ligne y (attention à l'ordre : y d'abord, x ensuite).
 * - spawnPoints : positions des cases SPAWN, à titre indicatif — toujours
 *   déductible en reparcourant `tiles` (voir findSpawnPoints côté
 *   Generation/Maps), pour que les deux ne puissent jamais se désynchroniser.
 *
 * Cette interface est stable dès maintenant : les autres équipes peuvent
 * coder contre elle sans attendre que Generation/Maps ait terminé un
 * algorithme réel — voir createEmptyMap() plus bas pour une première
 * instance utilisable immédiatement.
 */
export interface GameMap {
  width: number;
  height: number;
  tiles: Tile[][];
  spawnPoints: Position[];
}
