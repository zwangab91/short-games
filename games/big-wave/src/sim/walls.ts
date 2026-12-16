/* Walls the player draws: the Reflector and Funnel families as tools, not only as fixed helpers.
   Pure geometry and bookkeeping; the budgets and the bed with the walls in it are in setup.ts.

   Each owned level of a wall family is a budget of cells: exactly as many as the family's helper
   shape covers at that level, so drawing never buys more wall than the helper has, only a
   different shape. A family with nothing drawn (`drawn[family]` absent) uses its helper; drawn
   walls replace the helper for that family. Erasing a wall returns its cells to the budget: the
   spec's "erased for a full refund", in the currency the walls are paid in. Walls never stand on
   the scored shore, so water piled against one never counts as run-up. */
import { cellsInShape } from '@short/water';
import type { Drawn, Wall, WallFamily } from '../rules/drawn';
import type { StageDef } from '../rules/stages';

export { WALL_FAMILIES, validDrawn, type Drawn, type Wall, type WallFamily } from '../rules/drawn';

function onShore(s: StageDef, c: number): boolean {
  const x = c % s.nx;
  const y = (c - x) / s.nx;
  const t = s.targetShore;
  return x >= t.x0 && x <= t.x1 && y >= t.y0 && y <= t.y1;
}

/** The cells a wall covers: the same one-cell-thick line the helpers are built from, off the scored shore. */
export function wallCells(s: StageDef, w: Wall): number[] {
  return cellsInShape(s.nx, s.ny, { kind: 'segment', x0: w.x0, y0: w.y0, x1: w.x1, y1: w.y1, radius: 0.75 }).filter((c) => !onShore(s, c));
}

/** Every cell a list of walls covers (walls that cross count their shared cells once). */
export function cellsOf(s: StageDef, walls: readonly Wall[]): number[] {
  const set = new Set<number>();
  for (const w of walls) for (const c of wallCells(s, w)) set.add(c);
  return [...set].sort((a, b) => a - b);
}

export function wallsUsed(s: StageDef, walls: readonly Wall[]): number {
  return cellsOf(s, walls).length;
}

const snap = (v: number, max: number) => Math.min(max, Math.max(0, Math.round(v)));

/**
 * Add a wall from (x0, y0) toward (x1, y1), snapped to cell centres. If the whole wall does not fit
 * in what is left of the budget it is shortened from the far end to the longest that does. Returns
 * the family's new list, or null if not even one cell fits (or the family is not owned).
 */
export function addWall(s: StageDef, walls: readonly Wall[], budget: number, x0: number, y0: number, x1: number, y1: number): Wall[] | null {
  const a = { x: snap(x0, s.nx - 1), y: snap(y0, s.ny - 1) };
  const b = { x: snap(x1, s.nx - 1), y: snap(y1, s.ny - 1) };
  const fits = (w: Wall) => wallsUsed(s, [...walls, w]) <= budget && wallCells(s, w).length > 0;
  const full: Wall = { x0: a.x, y0: a.y, x1: b.x, y1: b.y };
  if (fits(full)) return [...walls, full];
  // the longest prefix that fits, in whole cells along the wall
  const steps = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y));
  let lo = -1;
  let hi = steps;
  const at = (k: number): Wall => ({ x0: a.x, y0: a.y, x1: Math.round(a.x + ((b.x - a.x) * k) / (steps || 1)), y1: Math.round(a.y + ((b.y - a.y) * k) / (steps || 1)) });
  // fits(at(k)) is monotone in k: a longer wall covers every cell a shorter one does
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (fits(at(mid))) lo = mid;
    else hi = mid;
  }
  return lo < 0 ? null : [...walls, at(lo)];
}

/** Distance from a point to a wall, in cells. */
export function distanceTo(w: Wall, x: number, y: number): number {
  const dx = w.x1 - w.x0;
  const dy = w.y1 - w.y0;
  const len2 = dx * dx + dy * dy;
  const t = len2 > 0 ? Math.min(1, Math.max(0, ((x - w.x0) * dx + (y - w.y0) * dy) / len2)) : 0;
  return Math.hypot(x - (w.x0 + t * dx), y - (w.y0 + t * dy));
}

/** Remove the wall nearest (x, y) if it is within `reach` cells; returns the new list, or null if none is. */
export function removeWallNear(walls: readonly Wall[], x: number, y: number, reach = 2): Wall[] | null {
  let best = -1;
  let bestD = reach;
  walls.forEach((w, i) => {
    const d = distanceTo(w, x, y);
    if (d <= bestD) {
      bestD = d;
      best = i;
    }
  });
  return best < 0 ? null : walls.filter((_, i) => i !== best);
}
