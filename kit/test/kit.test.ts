import { describe, expect, it } from 'vitest';
import {
  createLoop,
  createSave,
  createStrings,
  hash32,
  makeRng,
  memoryKV,
  restoreRng,
  seedFrom,
  shellPlatform,
  type ShellBridge,
  type StringTable,
} from '../src/index';

describe('rng', () => {
  // Golden values produced by makeRng/hash32 in zwangab91/second-guess src/engine.js (commit 9f494b3).
  it('matches Second Guess for the same seed', () => {
    const r = makeRng(12345);
    expect([r.u(), r.u(), r.u(), r.u(), r.u()]).toEqual([
      0.9797282677609473, 0.3067522644996643, 0.484205421525985, 0.817934412509203, 0.5094283693470061,
    ]);
    expect(makeRng(0).u()).toBe(0.3588899802416563);
    expect(makeRng(7).perm(6)).toEqual([4, 1, 2, 3, 5, 0]);
    expect(makeRng(7).int(1000)).toBe(11);
    expect(hash32('house-edge')).toBe(3182300232);
  });

  it('forks do not depend on how far the parent has run', () => {
    const a = makeRng(99);
    const early = a.fork('case-2').u();
    for (let i = 0; i < 1000; i++) a.u();
    expect(a.fork('case-2').u()).toBe(early);
    expect(a.fork('case-3').u()).not.toBe(early);
  });

  it('restores mid-stream', () => {
    const a = makeRng(5);
    for (let i = 0; i < 17; i++) a.u();
    const b = restoreRng(5, a.state());
    expect([b.u(), b.u(), b.fork('x').u()]).toEqual([a.u(), a.u(), a.fork('x').u()]);
  });

  it('is roughly uniform and seeds differ', () => {
    const r = makeRng(seedFrom('uniform', 1));
    let sum = 0;
    const n = 200_000;
    for (let i = 0; i < n; i++) sum += r.u();
    expect(Math.abs(sum / n - 0.5)).toBeLessThan(0.005);
    expect(seedFrom('a', 1)).not.toBe(seedFrom('a', 2));
    expect(seedFrom('ab', 'c')).not.toBe(seedFrom('a', 'bc'));
  });
});

describe('loop', () => {
  it('runs fixed steps and reports the leftover fraction', () => {
    const steps: number[] = [];
    let alpha = -1;
    const loop = createLoop((dt, s) => { expect(dt).toBeCloseTo(1 / 60, 12); steps.push(s); }, (a) => { alpha = a; });
    loop.frame(1000);
    expect(steps.length).toBe(0);
    loop.frame(1040); // 40 ms = 2 steps of 16.67 ms and 0.4 of a step left over
    expect(steps).toEqual([0, 1]);
    expect(alpha).toBeCloseTo(0.4, 6);
  });

  it('drops time after a long stall instead of spiralling', () => {
    let n = 0;
    const loop = createLoop(() => { n++; }, () => {}, { maxSteps: 5 });
    loop.frame(0);
    loop.frame(10_000);
    expect(n).toBe(5);
    loop.frame(10_017);
    expect(n).toBe(6);
  });

  it('advance steps without a clock', () => {
    let n = 0;
    const loop = createLoop(() => { n++; }, () => { throw new Error('advance must not render'); });
    loop.advance(120);
    expect(n).toBe(120);
    expect(loop.step).toBe(120);
  });
});

describe('save', () => {
  interface V2 { nights: number; fingers: number }
  const spec = {
    game: 'demo',
    version: 2,
    defaults: (): V2 => ({ nights: 0, fingers: 5 }),
    migrate: (data: unknown, from: number): unknown => (from === 1 ? { nights: (data as { n: number }).n, fingers: 5 } : data),
    validate: (d: unknown): boolean => typeof (d as V2).nights === 'number',
  };

  it('round-trips and reports where the data came from', async () => {
    const kv = memoryKV();
    const store = createSave<V2>(kv, spec);
    expect(await store.load()).toEqual({ data: { nights: 0, fingers: 5 }, source: 'defaults' });
    await store.save({ nights: 3, fingers: 4 });
    expect(await store.load()).toEqual({ data: { nights: 3, fingers: 4 }, source: 'main' });
  });

  it('falls back to the backup when the main save is damaged', async () => {
    const kv = memoryKV();
    const store = createSave<V2>(kv, spec);
    await store.save({ nights: 1, fingers: 5 });
    await store.save({ nights: 2, fingers: 5 });
    await kv.set('demo.save', (await kv.get('demo.save'))!.slice(0, 25)); // truncated write
    expect(await store.load()).toEqual({ data: { nights: 1, fingers: 5 }, source: 'backup' });
    await kv.set('demo.save', JSON.stringify({ game: 'demo', v: 2, at: 0, sum: 1, data: { nights: 9, fingers: 9 } })); // edited by hand
    expect((await store.load()).source).toBe('backup');
  });

  it('migrates old versions and refuses newer ones', async () => {
    const old = { n: 4 };
    const kv = memoryKV({ 'demo.save': JSON.stringify({ game: 'demo', v: 1, at: 0, sum: hash32(JSON.stringify(old)), data: old }) });
    expect(await createSave<V2>(kv, spec).load()).toEqual({ data: { nights: 4, fingers: 5 }, source: 'main' });
    const future = { nights: 1, fingers: 1, extra: true };
    const kv2 = memoryKV({ 'demo.save': JSON.stringify({ game: 'demo', v: 3, at: 0, sum: hash32(JSON.stringify(future)), data: future }) });
    expect((await createSave<V2>(kv2, spec).load()).source).toBe('defaults');
  });

  it('a damaged main save never replaces a good backup', async () => {
    const kv = memoryKV();
    const store = createSave<V2>(kv, spec);
    await store.save({ nights: 1, fingers: 5 });
    await store.save({ nights: 2, fingers: 5 }); // backup now holds nights: 1
    await kv.set('demo.save', 'garbage');
    await store.save({ nights: 3, fingers: 5 }); // must not copy the garbage over the backup
    await kv.set('demo.save', 'garbage again');
    expect(await store.load()).toEqual({ data: { nights: 1, fingers: 5 }, source: 'backup' });
  });
});

describe('strings', () => {
  const table: StringTable = {
    'wick.left': { text: '{n} wick left', by: 'ai-draft' },
    stamp: { text: 'FAIR', by: 'owner' },
  };
  it('fills variables and flags missing keys', () => {
    const missing: string[] = [];
    const t = createStrings(table, (k) => missing.push(k));
    expect(t('wick.left', { n: 12 })).toBe('12 wick left');
    expect(t('stamp')).toBe('FAIR');
    expect(t('nope')).toBe('⟦nope⟧');
    expect(missing).toEqual(['nope']);
  });
});

describe('platform', () => {
  it('routes every call through the shell bridge', async () => {
    const calls: string[] = [];
    const store = new Map<string, string>();
    const bridge: ShellBridge = {
      info: { steam: true, language: 'ZH-CN', version: '0.0.1' },
      kvGet: async (k) => store.get(k) ?? null,
      kvSet: async (k, v) => void store.set(k, v),
      unlock: async (id) => void calls.push('unlock ' + id),
      submitScore: async (b, s) => { calls.push(`score ${b} ${s}`); return true; },
      onOverlay: (cb) => cb(true),
      setFullscreen: async (on) => void calls.push('fullscreen ' + on),
      openStorePage: () => void calls.push('store'),
      quit: () => void calls.push('quit'),
    };
    const p = shellPlatform(bridge);
    expect(p.kind).toBe('steam');
    expect(p.language).toBe('zh-cn');
    await p.kv.set('a', '1');
    expect(await p.kv.get('a')).toBe('1');
    p.unlock('ACH_FIRST_NIGHT');
    expect(await p.submitScore('graveyard', 12)).toBe(true);
    let overlay = false;
    p.onOverlay((open) => { overlay = open; });
    await p.setFullscreen(true);
    p.openStorePage();
    p.quit();
    expect(overlay).toBe(true);
    expect(calls).toEqual(['unlock ACH_FIRST_NIGHT', 'score graveyard 12', 'fullscreen true', 'store', 'quit']);
    expect(p.desktop).toBe(true);
    expect(p.deck).toBe(false);
    expect(shellPlatform({ ...bridge, info: { ...bridge.info, steam: false, deck: true } })).toMatchObject({ kind: 'web', desktop: true, deck: true });
  });
});
