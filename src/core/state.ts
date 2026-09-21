// Réexporte les interfaces partagées de types/ (Phase 0) pour que le reste
// de core/ (et ses tests) importe tout depuis un seul point d'entrée.
export type { Position } from "../../types/Position";
export type { Direction } from "../../types/Direction";
export type { Player } from "../../types/Player";
export type { Bomb } from "../../types/Bomb";
export type { Explosion } from "../../types/Explosion";
export type { GameMap } from "../../types/Map";
export { TileType } from "../../types/Map";
export type { GameState } from "../../types/GameState";
export { GameStatus } from "../../types/GameState";

import type { GameState } from "../../types/GameState";
import type { GameMap } from "../../types/Map";
import { GameStatus } from "../../types/GameState";

// Le Core reçoit une GameMap déjà construite (par ex. via
// Generation/Maps' createEmptyMap()) — il ne sait pas comment en fabriquer une.
export function createInitialState(map: GameMap): GameState {
  return {
    map,
    players: [],
    bombs: [],
    explosions: [],
    status: GameStatus.WAITING,
  };
}
