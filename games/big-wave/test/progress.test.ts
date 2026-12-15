import { describe, expect, it } from 'vitest';
import { createSave, memoryKV } from '@short/kit';
import tuning from '../content/tuning/pond.json';
import type { Economy } from '../src/rules/economy';
import { buy, canBuy, newProgress, nextCost, SAVE_VERSION, score, validateProgress, type Progress } from '../src/rules/progress';

const econ = tuning.economy as Economy;
const heights = tuning.flagHeights;

describe('progress', () => {
  it('buys a level when it can pay, and only then', () => {
    const p = newProgress(3);
    expect(canBuy(econ, p, 'mass')).toBe(false);
    expect(buy(econ, p, 'mass')).toBe(false);
    p.spray = nextCost(econ, p, 'mass')!;
    expect(buy(econ, p, 'mass')).toBe(true);
    expect(p.spray).toBe(0);
    expect(p.owned.mass).toBe(1);
  });

  it('stops at the last level of a family', () => {
    const p = newProgress(3);
    p.spray = 1e9;
    for (let i = 0; i < 10; i++) buy(econ, p, 'aim');
    expect(p.owned.aim).toBe(econ.costs.aim.length);
    expect(nextCost(econ, p, 'aim')).toBeNull();
    expect(p.spray).toBe(1e9 - econ.costs.aim.reduce((a, b) => a + b, 0));
  });

  it('pays for run-up every run and for each flag only the first time', () => {
    const p = newProgress(3);
    const r1 = score(econ, heights, p, { runUp: heights[0]! + 0.001, flags: [heights[0]! + 0.001, null, null] });
    expect(r1.newFlags).toEqual([0]);
    expect(r1.flagSpray).toBe(econ.flagBonus[0]);
    expect(r1.newBest).toBe(true);
    const r2 = score(econ, heights, p, { runUp: heights[0]! + 0.001, flags: [heights[0]! + 0.001, null, null] });
    expect(r2.newFlags).toEqual([]);
    expect(r2.newBest).toBe(false);
    expect(r2.earned).toBe(r2.runSpray);
    expect(p.runs).toBe(2);
    expect(p.spray).toBe(r1.earned + r2.earned);
  });

  it('a flag counts within half a height step of its bed, not below', () => {
    const p = newProgress(3);
    score(econ, heights, p, { runUp: 0.1, flags: [heights[0]! - econ.margin * 1.5, null, null] });
    expect(p.flags[0]).toBe(false);
    score(econ, heights, p, { runUp: 0.1, flags: [heights[0]! - econ.margin * 0.5, null, null] });
    expect(p.flags[0]).toBe(true);
  });

  it('wetting the post finishes the stage once', () => {
    const p = newProgress(3);
    const r = score(econ, heights, p, { runUp: 0.5, flags: heights.map((h) => h + 0.01) });
    expect(r.finishedNow).toBe(true);
    expect(p.finished).toBe(true);
    const again = score(econ, heights, p, { runUp: 0.5, flags: heights.map((h) => h + 0.01) });
    expect(again.finishedNow).toBe(false);
  });

  it('saves and loads through the kit, and rejects a broken save', async () => {
    const kv = memoryKV();
    const spec = { game: 'big-wave', version: SAVE_VERSION, defaults: () => newProgress(3), validate: validateProgress };
    const store = createSave<Progress>(kv, spec);
    const p = newProgress(3);
    p.spray = 123;
    p.owned.mass = 2;
    p.aim = [80.5, 60];
    await store.save(p);
    const back = await store.load();
    expect(back.source).toBe('main');
    expect(back.data).toEqual(p);
    expect(validateProgress({ ...p, spray: -1 })).toBe(false);
    expect(validateProgress({ ...p, owned: { mass: 1.5, impact: 0, aim: 0 } })).toBe(false);
  });
});
