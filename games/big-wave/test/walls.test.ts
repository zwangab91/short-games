/* Drawn walls: budgets equal to the helpers, shortened to fit, never on the scored shore, erased
   for a full refund, and standing in the solver's bed in place of the helper. */
import { describe, expect, it } from 'vitest';
import { FJORD, LAKE, STAGES, stageBed } from '../src/rules/stages';
import { familyCells, flagRegion, funnelCells, reflectorCells, wallBudget, wallsBed } from '../src/sim/setup';
import { addWall, cellsOf, removeWallNear, validDrawn, wallCells, wallsUsed, type Wall } from '../src/sim/walls';

describe('drawn walls', () => {
  it("a level's budget is exactly the cells its helper covers", () => {
    for (let lv = 1; lv <= 3; lv++) {
      expect(wallBudget(LAKE, 'reflector', lv)).toBe(reflectorCells(LAKE, LAKE.fixedDrop, lv).length);
      expect(wallBudget(FJORD, 'funnel', lv)).toBe(funnelCells(FJORD, lv).length);
      expect(wallBudget(FJORD, 'reflector', lv)).toBeGreaterThan(wallBudget(FJORD, 'reflector', lv - 1));
    }
    expect(wallBudget(LAKE, 'reflector', 0)).toBe(0);
    expect(wallBudget(LAKE, 'funnel', 3)).toBe(0); // the lake has no funnel
  });

  it('a wall that fits is placed whole, snapped to cell centres', () => {
    const walls = addWall(LAKE, [], 100, 40.4, 60.6, 40.2, 70.4)!;
    expect(walls).toEqual([{ x0: 40, y0: 61, x1: 40, y1: 70 }]);
    expect(wallsUsed(LAKE, walls)).toBe(10);
  });

  it('a wall too long for what is left is shortened from the far end, never over budget', () => {
    const first = addWall(LAKE, [], 25, 30, 40, 30, 59)!; // 20 cells
    const second = addWall(LAKE, first, 25, 50, 40, 50, 80)!; // 41 cells asked, 5 left
    expect(second[1]).toEqual({ x0: 50, y0: 40, x1: 50, y1: 44 });
    expect(wallsUsed(LAKE, second)).toBe(25);
    expect(addWall(LAKE, second, 25, 70, 40, 70, 50)).toBeNull(); // nothing left
    expect(addWall(LAKE, [], 0, 70, 40, 70, 50)).toBeNull(); // not owned
  });

  it('cells shared by crossing walls are paid for once', () => {
    const a: Wall = { x0: 30, y0: 50, x1: 50, y1: 50 };
    const b: Wall = { x0: 40, y0: 40, x1: 40, y1: 60 };
    expect(wallsUsed(LAKE, [a, b])).toBe(wallCells(LAKE, a).length + wallCells(LAKE, b).length - 1);
  });

  it('walls never stand on the scored shore, so a wet crest is never run-up', () => {
    for (const s of [LAKE, FJORD]) {
      const t = s.targetShore;
      const across: Wall = { x0: t.x0 - 10, y0: Math.round((t.y0 + t.y1) / 2), x1: s.nx - 1, y1: Math.round((t.y0 + t.y1) / 2) };
      const cells = wallCells(s, across);
      expect(cells.length).toBeGreaterThan(0);
      for (const c of cells) {
        const x = c % s.nx;
        const y = Math.floor(c / s.nx);
        expect(x >= t.x0 && x <= t.x1 && y >= t.y0 && y <= t.y1).toBe(false);
      }
    }
  });

  it('every flag is measured inside the scored shore, so no wall can stand on a flag either', () => {
    for (const s of Object.values(STAGES)) {
      const t = s.targetShore;
      for (const f of s.flags) {
        const r = flagRegion(s, f);
        expect(r.x0 >= t.x0 && r.x1 <= t.x1 && r.y0 >= t.y0 && r.y1 <= t.y1).toBe(true);
      }
    }
  });

  it('erasing removes the nearest wall within reach and frees its cells', () => {
    const walls = addWall(LAKE, addWall(LAKE, [], 60, 30, 40, 30, 59)!, 60, 50, 40, 50, 59)!;
    const after = removeWallNear(walls, 49.2, 45)!;
    expect(after).toEqual([walls[0]]);
    expect(wallsUsed(LAKE, after)).toBe(20);
    expect(removeWallNear(walls, 40, 45)).toBeNull(); // 10 cells from both
  });

  it('drawn walls replace the helper in the bed for their family only; an empty list means no wall', () => {
    const bed = stageBed(FJORD);
    const drop: [number, number] = [70, 48];
    const owned = { reflector: 2, funnel: 1 };
    const mine: Wall[] = [{ x0: 60, y0: 30, x1: 60, y1: 66 }];
    const walls = wallsBed(FJORD, bed, drop, owned, { reflector: mine });
    const drawnCells = new Set(cellsOf(FJORD, mine));
    const funnel = new Set(funnelCells(FJORD, 1));
    for (let c = 0; c < bed.length; c++) {
      if (funnel.has(c)) expect(walls[c]).toBe(Math.max(bed[c]!, FJORD.level) + FJORD.funnel!.height);
      else if (drawnCells.has(c)) expect(walls[c]).toBe(Math.max(bed[c]!, FJORD.level + FJORD.reflector!.height));
      else expect(walls[c]).toBe(bed[c]);
    }
    // the helper's cells are not raised when the family is drawn
    expect(familyCells(FJORD, 'reflector', 2, drop, { reflector: mine })).toEqual(cellsOf(FJORD, mine));
    expect(wallsBed(FJORD, bed, drop, owned, { reflector: [], funnel: [] })).toEqual(Float64Array.from(bed));
    // nothing drawn: exactly the helpers, as the sweep builds them
    expect(familyCells(FJORD, 'reflector', 2, drop, {})).toEqual(reflectorCells(FJORD, drop, 2));
  });

  it('a saved record is checked for shape and grid bounds', () => {
    expect(validDrawn(LAKE, {})).toBe(true);
    expect(validDrawn(LAKE, { reflector: [{ x0: 1, y0: 2, x1: 3, y1: 4 }] })).toBe(true);
    expect(validDrawn(LAKE, { reflector: [{ x0: 1, y0: 2, x1: 3, y1: 400 }] })).toBe(false);
    expect(validDrawn(LAKE, { pump: [] })).toBe(false);
    expect(validDrawn(LAKE, [])).toBe(false);
    expect(validDrawn(LAKE, null)).toBe(false);
  });
});
