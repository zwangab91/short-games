import { describe, expect, it } from 'vitest';
import { createSave, memoryKV } from '@short/kit';
import tuning from '../content/tuning/pond.json';
import type { Economy } from '../src/rules/economy';
import {
  buy,
  canBuy,
  enterStage,
  isUnlocked,
  migrateSave,
  newProgress,
  newSave,
  nextCost,
  SAVE_VERSION,
  score,
  validateProgress,
  validateSave,
  type SaveData,
} from '../src/rules/progress';
import { POND } from '../src/rules/stages';

const econ = tuning.economy as Economy;
const heights = tuning.flagHeights;

describe('progress', () => {
  it('buys a level when it can pay, and only then', () => {
    const p = newProgress(POND);
    expect(canBuy(econ, p, 'mass')).toBe(false);
    expect(buy(econ, p, 'mass')).toBe(false);
    p.spray = nextCost(econ, p, 'mass')!;
    expect(buy(econ, p, 'mass')).toBe(true);
    expect(p.spray).toBe(0);
    expect(p.owned.mass).toBe(1);
  });

  it('stops at the last level of a family', () => {
    const p = newProgress(POND);
    p.spray = 1e9;
    for (let i = 0; i < 10; i++) buy(econ, p, 'aim');
    expect(p.owned.aim).toBe(econ.costs.aim.length);
    expect(nextCost(econ, p, 'aim')).toBeNull();
    expect(p.spray).toBe(1e9 - econ.costs.aim.reduce((a, b) => a + b, 0));
  });

  it('pays for run-up every run and for each flag only the first time', () => {
    const p = newProgress(POND);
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
    const p = newProgress(POND);
    score(econ, heights, p, { runUp: 0.1, flags: [heights[0]! - econ.margin * 1.5, null, null] });
    expect(p.flags[0]).toBe(false);
    score(econ, heights, p, { runUp: 0.1, flags: [heights[0]! - econ.margin * 0.5, null, null] });
    expect(p.flags[0]).toBe(true);
  });

  it('wetting the post finishes the stage once', () => {
    const p = newProgress(POND);
    const r = score(econ, heights, p, { runUp: 0.5, flags: heights.map((h) => h + 0.01) });
    expect(r.finishedNow).toBe(true);
    expect(p.finished).toBe(true);
    const again = score(econ, heights, p, { runUp: 0.5, flags: heights.map((h) => h + 0.01) });
    expect(again.finishedNow).toBe(false);
  });

  it('saves and loads through the kit, and rejects a broken save', async () => {
    const kv = memoryKV();
    const spec = { game: 'big-wave', version: SAVE_VERSION, defaults: newSave, migrate: migrateSave, validate: validateSave };
    const store = createSave<SaveData>(kv, spec);
    const d = newSave();
    d.stages.pond!.spray = 123;
    d.stages.pond!.owned.mass = 2;
    d.stages.pond!.aim = [80.5, 60];
    await store.save(d);
    const back = await store.load();
    expect(back.source).toBe('main');
    expect(back.data).toEqual(d);
    expect(validateProgress({ ...d.stages.pond!, spray: -1 })).toBe(false);
    expect(validateProgress({ ...d.stages.pond!, owned: { mass: 1.5, impact: 0, aim: 0, reflector: 0, funnel: 0 } })).toBe(false);
    expect(validateProgress({ ...d.stages.pond!, owned: { mass: 1, impact: 0, aim: 0, reflector: 0 } })).toBe(false); // no funnel: a version 2 record
    expect(validateSave({ ...d, current: 'lake' })).toBe(false); // the lake is locked until the pond is finished
  });

  it('a version 1 save (the pond alone) migrates to the current version with nothing lost', async () => {
    const kv = memoryKV();
    const v1 = { stage: 'pond', spray: 77, owned: { mass: 3, impact: 1, aim: 1 }, best: 0.31, flags: [true, true, false], runs: 9, finished: false, aim: [88, 18], earned: 900 };
    // write it the way C2's build did, through the kit at version 1
    await createSave(kv, { game: 'big-wave', version: 1, defaults: () => v1 }).save(v1);
    const store = createSave<SaveData>(kv, { game: 'big-wave', version: SAVE_VERSION, defaults: newSave, migrate: migrateSave, validate: validateSave });
    const { data, source } = await store.load();
    expect(source).toBe('main');
    expect(data.current).toBe('pond');
    expect(data.stages.pond).toEqual({ ...v1, owned: { mass: 3, impact: 1, aim: 1, reflector: 0, funnel: 0 }, drawn: {} });
  });

  it('a version 2 save (pond and lake, no Funnel) migrates to the current version with nothing lost', async () => {
    const kv = memoryKV();
    const pond = { stage: 'pond', spray: 12, owned: { mass: 4, impact: 2, aim: 1, reflector: 0 }, best: 0.5, flags: [true, true, true], runs: 12, finished: true, aim: [96, 58], earned: 3000 };
    const lake = { stage: 'lake', spray: 340, owned: { mass: 2, impact: 1, aim: 1, reflector: 2 }, best: 4.1, flags: [true, false, false], runs: 8, finished: false, aim: [86, 64], earned: 1200 };
    const v2 = { current: 'lake', stages: { pond, lake } };
    // written the way the C3 lake build did, through the kit at version 2
    await createSave(kv, { game: 'big-wave', version: 2, defaults: () => v2 }).save(v2);
    const store = createSave<SaveData>(kv, { game: 'big-wave', version: SAVE_VERSION, defaults: newSave, migrate: migrateSave, validate: validateSave });
    const { data, source } = await store.load();
    expect(source).toBe('main');
    expect(data).toEqual({
      current: 'lake',
      stages: { pond: { ...pond, owned: { ...pond.owned, funnel: 0 }, drawn: {} }, lake: { ...lake, owned: { ...lake.owned, funnel: 0 }, drawn: {} } },
    });
  });

  it('a version 3 save (helpers only) migrates to version 4 with no walls drawn, so every helper still stands', async () => {
    const kv = memoryKV();
    const lake = { stage: 'lake', spray: 340, owned: { mass: 2, impact: 1, aim: 1, reflector: 2, funnel: 0 }, best: 4.1, flags: [true, false, false], runs: 8, finished: false, aim: [86, 64], earned: 1200 };
    const pond = { ...newProgress(POND), finished: true } as Record<string, unknown>;
    delete pond.drawn;
    const v3 = { current: 'lake', stages: { pond, lake } };
    await createSave(kv, { game: 'big-wave', version: 3, defaults: () => v3 }).save(v3);
    const store = createSave<SaveData>(kv, { game: 'big-wave', version: SAVE_VERSION, defaults: newSave, migrate: migrateSave, validate: validateSave });
    const { data, source } = await store.load();
    expect(source).toBe('main');
    expect(data.stages.lake).toEqual({ ...lake, drawn: {} });
    expect(data.stages.pond!.drawn).toEqual({});
  });

  it('drawn walls are saved and loaded; a wall outside the grid or a family that does not exist is refused', async () => {
    const kv = memoryKV();
    const store = createSave<SaveData>(kv, { game: 'big-wave', version: SAVE_VERSION, defaults: newSave, migrate: migrateSave, validate: validateSave });
    const d = newSave();
    d.stages.pond!.finished = true;
    enterStage(d, 'lake');
    d.stages.lake!.owned.reflector = 1;
    d.stages.lake!.drawn = { reflector: [{ x0: 40, y0: 60, x1: 40, y1: 75 }] };
    await store.save(d);
    expect((await store.load()).data).toEqual(d);
    expect(validateProgress({ ...d.stages.lake!, drawn: { reflector: [{ x0: 40, y0: 60, x1: 400, y1: 75 }] } })).toBe(false);
    expect(validateProgress({ ...d.stages.lake!, drawn: { moat: [] } })).toBe(false);
    expect(validateProgress({ ...d.stages.lake!, drawn: { reflector: [{ x0: 40, y0: NaN, x1: 4, y1: 5 }] } })).toBe(false);
  });

  it('the lake opens when the pond is finished, with Aim owned and its own spray', () => {
    const d = newSave();
    d.stages.pond!.spray = 500;
    expect(isUnlocked(d, 'lake')).toBe(false);
    expect(enterStage(d, 'lake')).toBe(false);
    d.stages.pond!.finished = true;
    expect(enterStage(d, 'lake')).toBe(true);
    expect(d.current).toBe('lake');
    expect(d.stages.lake!.owned).toEqual({ mass: 0, impact: 0, aim: 1, reflector: 0, funnel: 0 });
    expect(d.stages.lake!.spray).toBe(0);
    expect(validateSave(d)).toBe(true);
    // going back keeps both records
    expect(enterStage(d, 'pond')).toBe(true);
    expect(d.stages.lake).toBeDefined();
  });

  it('the fjord opens when the lake is finished', () => {
    const d = newSave();
    d.stages.pond!.finished = true;
    expect(enterStage(d, 'lake')).toBe(true);
    expect(isUnlocked(d, 'fjord')).toBe(false);
    expect(enterStage(d, 'fjord')).toBe(false);
    d.stages.lake!.finished = true;
    expect(enterStage(d, 'fjord')).toBe(true);
    expect(d.stages.fjord!.owned).toEqual({ mass: 0, impact: 0, aim: 1, reflector: 0, funnel: 0 });
    expect(validateSave(d)).toBe(true);
  });
});
