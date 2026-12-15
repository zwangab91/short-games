import { describe, expect, it } from 'vitest';
import { FALL_STEPS, newRun, stepRun, type RunAction, type RunEvent } from '../src/rules/run';
import { POND, stageBed } from '../src/rules/stages';
import { runSteps } from '../src/sim/setup';

const bed = stageBed(POND);
const lv = { mass: 0, impact: 0 };

function drive(canAim: boolean, script: (step: number) => RunAction[], steps: number) {
  const s = newRun(POND);
  const log: RunEvent[] = [];
  for (let i = 0; i < steps; i++) log.push(...stepRun(s, POND, lv, canAim, bed, script(i), 1 / 60));
  return { s, log };
}

describe('the run state machine', () => {
  it('drop, fall, impact, run exactly runSteps solver steps, then ask for the score', () => {
    const { s, log } = drive(false, (i) => (i === 0 ? [{ type: 'drop' }] : []), 2000);
    expect(log[0]!.type).toBe('dropped');
    const impact = log.findIndex((e) => e.type === 'impact');
    expect(impact).toBeGreaterThan(0);
    const solved = log.filter((e) => e.type === 'solve').reduce((a, e) => a + (e.type === 'solve' ? e.steps : 0), 0);
    expect(solved).toBe(runSteps(POND));
    expect(log.filter((e) => e.type === 'settled').length).toBe(1);
    expect(s.phase).toBe('scoring');
  });

  it('the fall takes FALL_STEPS game steps and the playback follows the speed schedule', () => {
    const s = newRun(POND);
    stepRun(s, POND, lv, false, bed, [{ type: 'drop' }], 1 / 60);
    for (let i = 1; i < FALL_STEPS; i++) expect(stepRun(s, POND, lv, false, bed, [], 1 / 60).some((e) => e.type === 'impact')).toBe(i === FALL_STEPS - 1);
    const per: number[] = [];
    for (let i = 0; i < 60; i++) per.push(stepRun(s, POND, lv, false, bed, [], 1 / 60).reduce((a, e) => a + (e.type === 'solve' ? e.steps : 0), 0));
    const firstSecond = per.reduce((a, b) => a + b, 0);
    // 0.6 s at x1 and 0.4 s at x2: 1.4 simulated seconds
    expect(firstSecond * POND.dt).toBeCloseTo(1.4, 1);
  });

  it('skip finishes the same number of solver steps sooner', () => {
    const { log } = drive(false, (i) => (i === 0 ? [{ type: 'drop' }] : i === 40 ? [{ type: 'skip' }] : []), 200);
    const solved = log.reduce((a, e) => a + (e.type === 'solve' ? e.steps : 0), 0);
    expect(solved).toBe(runSteps(POND));
  });

  it('without Aim the drop lands on the fixed point; with Aim where the player chose, if that is water', () => {
    const a = drive(false, (i) => (i === 0 ? [{ type: 'aimAt', x: 80, y: 74 }, { type: 'drop' }] : []), 2);
    expect(a.s.drop).toEqual(POND.fixedDrop);
    const b = drive(true, (i) => (i === 0 ? [{ type: 'aimAt', x: 80, y: 74 }, { type: 'drop' }] : []), 2);
    expect(b.s.drop).toEqual([80, 74]);
    const c = drive(true, (i) => (i === 0 ? [{ type: 'aimAt', x: 150, y: 74 }, { type: 'drop' }] : []), 2);
    expect(c.s.drop).toEqual(POND.fixedDrop);
  });

  it('the score comes back as an action and the card waits for "again"', () => {
    const { s } = drive(false, (i) => (i === 0 ? [{ type: 'drop' }] : []), 2000);
    const ev = stepRun(s, POND, lv, false, bed, [{ type: 'scored', result: { runUp: 0.1, flags: [null, null, null] } }], 1 / 60);
    expect(ev.some((e) => e.type === 'result')).toBe(true);
    expect(s.phase).toBe('card');
    stepRun(s, POND, lv, false, bed, [{ type: 'drop' }], 1 / 60);
    expect(s.phase).toBe('card');
    stepRun(s, POND, lv, false, bed, [{ type: 'again' }], 1 / 60);
    expect(s.phase).toBe('aim');
  });
});
