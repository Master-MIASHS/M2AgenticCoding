import type { Position } from "./Position";

export interface Bomb {
  id: string;
  ownerId: string;
  position: Position;
  range: number;
  timer: number;
}
