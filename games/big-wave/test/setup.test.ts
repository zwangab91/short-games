import { describe, expect, it } from 'vitest';
import { FJORD, LAKE, POND, STAGES, stageBed, type StageDef } from '../src/rules/stages';
import { aimAllowed, clampAim, flagHeight, funnelBed, funnelCells, reflectorBed, reflectorCells, runSteps, splashFor, stageHash, wallsBed } from '../src/sim/setup';

describe.each(Object.values(STAGES).map((s) => [s.id, s] as [string, StageDef]))('setup, %s: what each upgrade level means to the solver', (_, POND) => {
  it('Mass sets the splash volume, about x2 per level', () => {
    for (let m = 0; m < POND.mass.length; m++) expect(splashFor(POND, { mass: m, impact: 0 }, [10, 10]).volume).toBe(POND.mass[m]);
    for (let m = 1; m < POND.mass.length; m++) expect(POND.mass[m]! / POND.mass[m - 1]!).toBeCloseTo(2, 5);
  });

  it('Impact tightens the mound, never under 2 cells', () => {
    let prev = Infinity;
    for (let i = 0; i < POND.impact.length; i++) {
      const r = splashFor(POND, { mass: 0, impact: i }, [10, 10]).radius;
      expect(r).toBeLessThan(prev);
      expect(r).toBeGreaterThanOrEqual(2);
      prev = r;
    }
  });

  it('dt is stable (CFL <= 0.5) for the tallest mound on the deepest water', () => {
    const bed = stageBed(POND);
    let deepest = 0;
    for (const b of bed) deepest = Math.max(deepest, POND.level - b);
    const tallest = splashFor(POND, { mass: POND.mass.length - 1, impact: POND.impact.length - 1 }, [0, 0]);
    const peak = tallest.volume / (2 * Math.PI * tallest.radius ** 2 * POND.cell ** 2);
    const cfl = (POND.dt * Math.sqrt(2 * 9.81 * (deepest + peak))) / POND.cell;
    expect(cfl).toBeLessThanOrEqual(0.5);
    expect(POND.guardDepth).toBeGreaterThan(deepest + peak * 0.9);
    // and the guard trips before the step itself goes unstable
    expect((POND.dt * Math.sqrt(2 * 9.81 * POND.guardDepth)) / POND.cell).toBeLessThanOrEqual(0.5);
  });

  it('the terrain is a pure function of the stage', () => {
    expect(stageBed(POND)).toEqual(stageBed(POND));
    expect(stageHash(POND)).toBe(stageHash(POND));
    expect(stageHash({ ...POND, seed: POND.seed + 1 })).not.toBe(stageHash(POND));
    expect(stageHash({ ...POND, dt: 0.005 })).not.toBe(stageHash(POND));
    // pacing and display do not invalidate the sweep
    expect(stageHash({ ...POND, speeds: [{ until: Infinity, x: 4 }], displayStep: 0.05, guardDepth: 9 })).toBe(stageHash(POND));
  });

  it('flags climb the beach and the post is the highest', () => {
    const bed = stageBed(POND);
    const h = POND.flags.map((f) => flagHeight(POND, bed, f));
    for (let k = 1; k < h.length; k++) expect(h[k]).toBeGreaterThan(h[k - 1]!);
    expect(h[0]).toBeGreaterThan(0);
  });

  it("the fixed drop point is open water and a run lasts the stage's seconds", () => {
    const bed = stageBed(POND);
    expect(aimAllowed(POND, bed, ...POND.fixedDrop)).toBe(true);
    expect(Math.abs(runSteps(POND) * POND.dt - POND.runSeconds)).toBeLessThanOrEqual(POND.dt / 2);
  });
});

describe('setup: where drops may land, and the reflector', () => {
  it('the pond refuses the beach; the lake keeps drops inside its buoy line', () => {
    expect(aimAllowed(POND, stageBed(POND), 150, 74)).toBe(false);
    expect(clampAim(POND, 150, 74)).toEqual([150, 74]);
    const bed = stageBed(LAKE);
    expect(aimAllowed(LAKE, bed, 80, 80)).toBe(true);
    // deep water, but past the buoys
    expect(LAKE.level - bed[80 * LAKE.nx + 92]!).toBeGreaterThan(LAKE.aimMinDepth);
    expect(aimAllowed(LAKE, bed, 92, 80)).toBe(false);
    // a click on the beach moves to the buoy line
    expect(clampAim(LAKE, 130, 80)).toEqual([86, 80]);
    expect(aimAllowed(LAKE, bed, ...clampAim(LAKE, 130, 80))).toBe(true);
  });

  it('the reflector stands behind the drop, longer each level, above the water and off the beach', () => {
    const r = LAKE.reflector!;
    const drop: [number, number] = [70, 80];
    let prev = 0;
    for (let lv = 1; lv <= r.halfWidth.length; lv++) {
      const cells = reflectorCells(LAKE, drop, lv);
      expect(cells.length).toBeGreaterThan(prev);
      prev = cells.length;
      // a dish behind the drop (the shore is to the east): its middle is behind, its arms reach forward
      const xs = cells.map((c) => c % LAKE.nx);
      expect(Math.min(...xs)).toBeLessThan(drop[0] - r.focal + 1);
      for (const c of cells) {
        const x = c % LAKE.nx;
        const y = Math.floor(c / LAKE.nx);
        const t = LAKE.targetShore;
        expect(x >= t.x0 && x <= t.x1 && y >= t.y0 && y <= t.y1).toBe(false);
      }
      const walls = reflectorBed(LAKE, stageBed(LAKE), drop, lv);
      for (const c of cells) expect(walls[c]).toBeGreaterThanOrEqual(LAKE.level + r.height);
    }
    expect(reflectorCells(LAKE, drop, 0)).toEqual([]);
    expect(reflectorCells(POND, drop, 1)).toEqual([]);
  });

  it('the funnel: two walls mirrored about the finish row, a wider mouth each level, up the valley past the post', () => {
    const f = FJORD.funnel!;
    const post = FJORD.flags[FJORD.flags.length - 1]!;
    const bed = stageBed(FJORD);
    let prevSpan = 0;
    for (let lv = 1; lv <= f.mouths.length; lv++) {
      const cells = funnelCells(FJORD, lv);
      const at = cells.map((c) => [c % FJORD.nx, Math.floor(c / FJORD.nx)] as const);
      // mirrored: every cell has its twin across the post's row
      const set = new Set(cells);
      for (const [x, y] of at) expect(set.has((2 * post.y - y) * FJORD.nx + x)).toBe(true);
      // the mouth opens wider and further out each level
      const xs = at.map(([x]) => x);
      expect(Math.min(...xs)).toBeLessThanOrEqual(f.mouths[lv - 1]![0] + 1);
      const span = Math.max(...at.map(([, y]) => Math.abs(y - post.y)));
      expect(span).toBeGreaterThan(prevSpan);
      prevSpan = span;
      // the channel runs past the finish post; no wall stands on the scored strip, so a wall crest never counts as run-up
      expect(Math.max(...xs)).toBeGreaterThan(post.x);
      const t = FJORD.targetShore;
      for (const [x, y] of at) expect(x >= t.x0 && x <= t.x1 && y >= t.y0 && y <= t.y1).toBe(false);
      // raised by `height` over the water or the ground, whichever is higher; nothing else touched
      const walls = funnelBed(FJORD, bed, lv);
      for (let c = 0; c < bed.length; c++) expect(walls[c]).toBe(set.has(c) ? Math.max(bed[c]!, FJORD.level) + f.height : bed[c]);
    }
    expect(funnelCells(FJORD, 0)).toEqual([]);
    expect(funnelCells(LAKE, 1)).toEqual([]);
  });

  it('wallsBed puts up the reflector, then the funnel, exactly as the sweep does', () => {
    const bed = stageBed(FJORD);
    const drop: [number, number] = [70, 48];
    expect(wallsBed(FJORD, bed, drop, { reflector: 2, funnel: 3 })).toEqual(funnelBed(FJORD, reflectorBed(FJORD, bed, drop, 2), 3));
    expect(wallsBed(FJORD, bed, drop, { reflector: 0, funnel: 0 })).toEqual(Float64Array.from(bed));
  });
});
