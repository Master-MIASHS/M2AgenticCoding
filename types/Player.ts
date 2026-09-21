import type { Position } from "./Position";
import type { Direction } from "./Direction";

export interface Player {
  id: string;
  position: Position;
  direction: Direction;
  alive: boolean;
  bombCount: number;
  bombRange: number;
}
