/* What the player drew, as the save holds it: walls per family, and the check a loaded save gets.
   Plain data with no solver behind it, so the rules (progress.ts) can hold it; the geometry and
   budgets are in sim/walls.ts and sim/setup.ts. */
import type { StageDef } from './stages';

export type WallFamily = 'reflector' | 'funnel';
export const WALL_FAMILIES: WallFamily[] = ['reflector', 'funnel'];

/** A straight wall one cell thick between two cell centres. */
export interface Wall {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Drawn walls per family; a family that is absent uses its helper. */
export type Drawn = Partial<Record<WallFamily, Wall[]>>;

/** A drawn-walls record read from a save: well formed, inside the grid. */
export function validDrawn(s: StageDef, d: unknown): d is Drawn {
  if (!d || typeof d !== 'object' || Array.isArray(d)) return false;
  for (const [k, list] of Object.entries(d as Record<string, unknown>)) {
    if (!WALL_FAMILIES.includes(k as WallFamily) || !Array.isArray(list)) return false;
    for (const w of list as Wall[]) {
      if (!w || typeof w !== 'object') return false;
      const xs = [w.x0, w.x1];
      const ys = [w.y0, w.y1];
      if (![...xs, ...ys].every((v) => Number.isFinite(v))) return false;
      if (xs.some((v) => v < 0 || v > s.nx - 1) || ys.some((v) => v < 0 || v > s.ny - 1)) return false;
    }
  }
  return true;
}
