import { describe, expect, it } from 'vitest';
import { POND, stageBed } from '../src/rules/stages';
import { aimAllowed, flagHeight, runSteps, splashFor, stageHash } from '../src/sim/setup';

describe('setup: what each upgrade level means to the solver', () => {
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
  });

  it('the terrain is a pure function of the stage', () => {
    expect(stageBed(POND)).toEqual(stageBed(POND));
    expect(stageHash(POND)).toBe(stageHash(POND));
    expect(stageHash({ ...POND, seed: 2 })).not.toBe(stageHash(POND));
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
    expect(aimAllowed(POND, bed, 150, 74)).toBe(false);
    expect(Math.abs(runSteps(POND) * POND.dt - POND.runSeconds)).toBeLessThanOrEqual(POND.dt / 2);
  });
});
