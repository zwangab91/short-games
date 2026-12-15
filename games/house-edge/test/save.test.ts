/* The save's version 1 -> 2 migration, through the kit's createSave with an in-memory store. */
import { describe, expect, it } from 'vitest';
import { createSave, memoryKV } from '@short/kit';
import { apply, cloneRun, newRun } from '../src/rules';
import { SAVE_VERSION, saveSpec } from '../src/game/save';

function v1Store(kv: ReturnType<typeof memoryKV>) {
  return createSave<{ run: unknown; seenReveal: boolean; liveOdds: boolean }>(kv, {
    game: 'house-edge',
    version: 1,
    defaults: () => ({ run: null, seenReveal: false, liveOdds: false }),
  });
}

describe('save', () => {
  it('is version 2', () => expect(SAVE_VERSION).toBe(2));

  it('migrates a version 1 save mid-case without changing the run', async () => {
    const run = newRun(42);
    apply(run, { type: 'next' });
    for (let i = 0; i < 7; i++) apply(run, { type: 'look' });
    for (const liveOdds of [false, true]) {
      const kv = memoryKV();
      await v1Store(kv).save({ run: cloneRun(run), seenReveal: true, liveOdds });
      const { data, source } = await createSave(kv, saveSpec).load();
      expect(source).toBe('main');
      expect(data.run).toEqual(run);
      expect(data.seenReveal).toBe(true);
      expect(data.liveOdds).toBe(liveOdds);
      expect(data.liveOddsUsed).toBe(liveOdds); // on at the time of the upgrade counts as used
    }
  });

  it('round-trips version 2 data', async () => {
    const kv = memoryKV();
    const store = createSave(kv, saveSpec);
    const d = { run: newRun(3), seenReveal: false, liveOdds: false, liveOddsUsed: true };
    await store.save(d);
    expect((await createSave(kv, saveSpec).load()).data).toEqual(d);
  });

  it('refuses a save whose run is broken, and falls back to defaults', async () => {
    const kv = memoryKV();
    await createSave(kv, { ...saveSpec, validate: () => true }).save({ run: { night: 'x' } as never, seenReveal: false, liveOdds: false, liveOddsUsed: false });
    const { data } = await createSave(kv, saveSpec).load();
    expect(data.run).toBeNull();
  });
});
