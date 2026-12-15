/* The save's migrations (1 -> 2 -> 3), through the kit's createSave with an in-memory store. */
import { describe, expect, it } from 'vitest';
import { createSave, memoryKV } from '@short/kit';
import { apply, cloneRun, newRun, newShift } from '../src/rules';
import { SAVE_VERSION, saveSpec } from '../src/game/save';

function oldStore<T>(kv: ReturnType<typeof memoryKV>, version: number, defaults: T) {
  return createSave<T>(kv, { game: 'house-edge', version, defaults: () => defaults });
}

function midCase() {
  const run = newRun(42);
  apply(run, { type: 'next' });
  for (let i = 0; i < 7; i++) apply(run, { type: 'look' });
  return run;
}

describe('save', () => {
  it('is version 3', () => expect(SAVE_VERSION).toBe(3));

  it('migrates a version 1 save mid-case without changing the run', async () => {
    const run = midCase();
    for (const liveOdds of [false, true]) {
      const kv = memoryKV();
      await oldStore(kv, 1, { run: null as unknown, seenReveal: false, liveOdds: false }).save({ run: cloneRun(run), seenReveal: true, liveOdds });
      const { data, source } = await createSave(kv, saveSpec).load();
      expect(source).toBe('main');
      expect(data.run).toEqual(run);
      expect(data.seenReveal).toBe(true);
      expect(data.liveOdds).toBe(liveOdds);
      expect(data.liveOddsUsed).toBe(liveOdds); // on at the time of the upgrade counts as used
      expect([data.shift, data.shiftBoard, data.dailyTaken, data.shiftBest]).toEqual([null, null, null, 0]);
    }
  });

  it('migrates a version 2 save: the campaign run is kept and there is no shift yet', async () => {
    const run = midCase();
    const kv = memoryKV();
    await oldStore(kv, 2, { run: null as unknown, seenReveal: false, liveOdds: false, liveOddsUsed: false }).save({
      run: cloneRun(run),
      seenReveal: true,
      liveOdds: false,
      liveOddsUsed: true,
    });
    const { data, source } = await createSave(kv, saveSpec).load();
    expect(source).toBe('main');
    expect(data).toEqual({ run, seenReveal: true, liveOdds: false, liveOddsUsed: true, shift: null, shiftBoard: null, dailyTaken: null, shiftBest: 0 });
  });

  it('round-trips version 3 data with a shift in progress beside the campaign', async () => {
    const kv = memoryKV();
    const shift = newShift(77);
    apply(shift, { type: 'next' });
    apply(shift, { type: 'look' });
    const d = { run: newRun(3), seenReveal: false, liveOdds: false, liveOddsUsed: true, shift, shiftBoard: 'graveyard-2026-12-15', dailyTaken: '2026-12-15', shiftBest: 12 };
    await createSave(kv, saveSpec).save(d);
    expect((await createSave(kv, saveSpec).load()).data).toEqual(d);
  });

  it('refuses a save whose run is broken, or whose slots are swapped, and falls back to defaults', async () => {
    const loose = { ...saveSpec, validate: () => true };
    const rest = { seenReveal: false, liveOdds: false, liveOddsUsed: false, shiftBoard: null, dailyTaken: null, shiftBest: 0 };
    const broken = { ...rest, run: { night: 'x' } as never, shift: null };
    const swapped = { ...rest, run: newShift(1), shift: newRun(1) };
    const badBoard = { ...rest, run: null, shift: newShift(1), shiftBoard: 7 as never };
    for (const bad of [broken, swapped, badBoard]) {
      const kv = memoryKV();
      await createSave(kv, loose).save(bad);
      const { data } = await createSave(kv, saveSpec).load();
      expect([data.run, data.shift]).toEqual([null, null]);
    }
  });
});
