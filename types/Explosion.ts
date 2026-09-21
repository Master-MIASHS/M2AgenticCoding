import type { Position } from "./Position";

export interface Explosion {
  id: string;
  bombId: string;
  cells: Position[];
  remaining: number;
}
