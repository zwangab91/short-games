/* Every probability the player is shown comes from src/rules/odds.ts. Each one is checked three
   ways, as in Second Guess (tests/check_engine.js): the formula, an independent exact value
   (BigInt arithmetic or brute enumeration), and a seeded simulation within 4.2 standard errors. */
import { describe, expect, it } from 'vitest';
import { makeRng } from '@short/kit';
import { binomGE, binomLE, binomPmf, chalkLines, comb, explain, liveLine, posterior, sayProb, tail } from '../src/rules/odds';
import { DEVICE_IDS, DEVICES, gaffOf, p, type DeviceId, type Rate } from '../src/rules/props';
import type { Verdict } from '../src/rules/run';

const Z = 4.2;

function combBig(n: number, k: number): bigint {
  if (k < 0 || k > n) return 0n;
  let c = 1n;
  for (let i = 1; i <= k; i++) c = (c * BigInt(n - k + i)) / BigInt(i);
  return c;
}

/** num / den for big integers, to double precision even when both are far beyond 1e308. */
function ratio(num: bigint, den: bigint): number {
  if (num === 0n) return 0;
  const shift = 64 - (num.toString(2).length - den.toString(2).length);
  const q = shift >= 0 ? (num << BigInt(shift)) / den : num / (den << BigInt(-shift));
  return Number(q) * 2 ** -shift;
}

/** Exact P(X >= k) or P(X <= k) for X ~ Binomial(n, a/b), by BigInt arithmetic. Shares no code with odds.ts. */
function exactTail(n: number, k: number, a: number, b: number, side: 'ge' | 'le'): number {
  const A = BigInt(a);
  const B = BigInt(b);
  let num = 0n;
  for (let i = 0; i <= n; i++) {
    if (side === 'ge' ? i < k : i > k) continue;
    num += combBig(n, i) * A ** BigInt(i) * (B - A) ** BigInt(n - i);
  }
  return ratio(num, B ** BigInt(n));
}

/** P(X >= k) by listing all 2^n outcomes, for n <= 16, with compensated summation so the
    65,536 terms do not pile up rounding error. Shares no code with odds.ts. */
function bruteGE(n: number, k: number, q: number): number {
  let s = 0;
  let comp = 0;
  for (let mask = 0; mask < 1 << n; mask++) {
    let c = 0;
    let pr = 1;
    for (let b = 0; b < n; b++) {
      if (mask & (1 << b)) {
        c++;
        pr *= q;
      } else pr *= 1 - q;
    }
    if (c < k) continue;
    const t = s + pr;
    comp += Math.abs(s) >= Math.abs(pr) ? s - t + pr : pr - t + s;
    s = t;
  }
  return s + comp;
}

const pairs: [DeviceId, string][] = DEVICE_IDS.flatMap((d) => DEVICES[d].gaffs.map((g) => [d, g.id] as [DeviceId, string]));

describe('comb', () => {
  it('known values', () => {
    expect(comb(0, 0)).toBe(1);
    expect(comb(10, 0)).toBe(1);
    expect(comb(10, 10)).toBe(1);
    expect(comb(10, 8)).toBe(45);
    expect(comb(10, 5)).toBe(252);
    expect(comb(20, 10)).toBe(184756);
    expect(comb(52, 5)).toBe(2598960);
    expect(comb(50, 25)).toBe(126410606437752);
    expect(comb(5, -1)).toBe(0);
    expect(comb(5, 6)).toBe(0);
  });

  it('equals exact BigInt values for every n <= 55', () => {
    for (let n = 0; n <= 55; n++) {
      for (let k = 0; k <= n; k++) expect(comb(n, k)).toBe(Number(combBig(n, k)));
    }
  });

  // KNOWN DISCREPANCY (src/rules/odds.ts, comb): its comment says each partial product is a
  // binomial coefficient, "so below 2^53 it is an exact integer", and calls it "exact for every n
  // this game uses". The partial product c * (n - k + i) is formed before the division by i, and it
  // can pass 2^53 even when the result does not: comb(56, 23) returns 3167295784216201, the true
  // value is 3167295784216200 (also wrong at (57, 22), (58, 23), (59, 22), (61, 20) ...). The error
  // is one unit in 1e16 and nothing in the rules calls comb (binomPmf uses logs), so no number the
  // player sees is affected. Remove .fails once comb is exact or its comment says what it does.
  it.fails('is exact whenever the true value is below 2^53, as its comment claims (fails at comb(56, 23))', () => {
    for (let n = 0; n <= 64; n++) {
      for (let k = 0; k <= n; k++) {
        const b = combBig(n, k);
        if (b < 2n ** 53n) expect(comb(n, k)).toBe(Number(b));
      }
    }
  });

  it('is within 1e-12 relative of the exact value up to n = 1000', () => {
    for (const n of [100, 200, 500, 1000]) {
      for (const k of [1, 3, Math.floor(n / 3), Math.floor(n / 2)]) {
        const exact = Number(combBig(n, k));
        expect(Math.abs(comb(n, k) - exact) / exact).toBeLessThan(1e-12);
      }
    }
  });
});

describe('binomGE and binomLE: formula against exact values', () => {
  it('8 or more heads in 10 fair tosses is 56/1024', () => {
    expect(Math.abs(binomGE(10, 8, 0.5) - 56 / 1024)).toBeLessThan(1e-12);
  });

  it('6 or fewer heads in 10 tosses of a heavy coin (70 in 100)', () => {
    // 1 - P(X >= 7), computed exactly: 0.3503892816
    expect(Math.abs(binomLE(10, 6, 0.7) - 0.3503892816)).toBeLessThan(1e-12);
  });

  it('agrees with exact rational arithmetic for every device rate, many (n, k)', () => {
    const rates: Rate[] = [];
    for (const d of DEVICE_IDS) rates.push(DEVICES[d].posted, ...DEVICES[d].gaffs.map((g) => g.rate));
    for (const r of rates) {
      for (const n of [1, 5, 10, 20, 31, 60]) {
        for (const k of [0, 1, Math.floor(n / 4), Math.floor(n / 2), n - 1, n]) {
          const q = p(r);
          expect(Math.abs(binomGE(n, k, q) - exactTail(n, k, r.num, r.den, 'ge'))).toBeLessThan(1e-12);
          expect(Math.abs(binomLE(n, k, q) - exactTail(n, k, r.num, r.den, 'le'))).toBeLessThan(1e-12);
        }
      }
    }
  });

  it('stays accurate for long watches (n = 200): relative 1e-9 on the far tails', () => {
    const cases: [number, number, number, number][] = [
      [200, 120, 1, 2],
      [200, 70, 1, 6],
      [200, 15, 1, 5],
      [200, 90, 70, 100],
    ];
    for (const [n, k, a, b] of cases) {
      for (const side of ['ge', 'le'] as const) {
        const exact = exactTail(n, k, a, b, side);
        const got = side === 'ge' ? binomGE(n, k, a / b) : binomLE(n, k, a / b);
        expect(exact).toBeGreaterThan(0);
        expect(Math.abs(got - exact)).toBeLessThanOrEqual(1e-9 * exact);
      }
    }
  });

  it('agrees with brute enumeration of all 2^n outcomes, n <= 16', () => {
    for (const q of [0.5, 0.7, 1 / 6, 0.1, 22 / 52]) {
      for (const n of [1, 4, 10, 16]) {
        for (let k = 0; k <= n; k++) {
          expect(Math.abs(binomGE(n, k, q) - bruteGE(n, k, q))).toBeLessThan(1e-12);
          // binomLE(k) = 1 - binomGE(k + 1)
          expect(Math.abs(binomLE(n, k, q) - (1 - bruteGE(n, k + 1, q)))).toBeLessThan(1e-12);
        }
      }
    }
  });

  it('edges: empty and full tails, and degenerate rates', () => {
    expect(binomGE(10, 0, 0.3)).toBe(1);
    expect(binomGE(10, -2, 0.3)).toBe(1);
    expect(binomGE(10, 11, 0.3)).toBe(0);
    expect(binomLE(10, -1, 0.3)).toBe(0);
    expect(binomLE(10, 10, 0.3)).toBe(1);
    expect(binomLE(10, 12, 0.3)).toBe(1);
    expect(binomPmf(10, 0, 0)).toBe(1);
    expect(binomPmf(10, 3, 0)).toBe(0);
    expect(binomPmf(10, 10, 1)).toBe(1);
    expect(binomPmf(10, 9, 1)).toBe(0);
    expect(binomPmf(10, 11, 0.5)).toBe(0);
    expect(binomPmf(10, -1, 0.5)).toBe(0);
    for (let k = 0; k <= 12; k++) expect(Math.abs(binomGE(12, k, 0.3) + binomLE(12, k - 1, 0.3) - 1)).toBeLessThan(1e-12);
  });
});

describe('binomial tails against a seeded simulation (400,000 runs each)', () => {
  const RUNS = 400_000;
  const cases: { n: number; k: number; q: number; side: 'ge' | 'le'; label: string }[] = [
    { n: 10, k: 8, q: 1 / 2, side: 'ge', label: 'fair coin, 8+ heads in 10' },
    { n: 10, k: 6, q: 70 / 100, side: 'le', label: 'heavy coin, 6 or fewer heads in 10' },
    { n: 20, k: 2, q: 5 / 20, side: 'le', label: 'fair drum, 2 or fewer of yours in 20' },
    { n: 30, k: 9, q: 1 / 6, side: 'ge', label: 'fair die, 9+ sixes in 30' },
  ];
  for (const c of cases) {
    it(`${c.label}: formula within ${Z} SE of ${RUNS} runs`, () => {
      const rng = makeRng(20261215 + c.n * 100 + c.k);
      let count = 0;
      for (let r = 0; r < RUNS; r++) {
        let h = 0;
        for (let i = 0; i < c.n; i++) if (rng.u() < c.q) h++;
        if (c.side === 'ge' ? h >= c.k : h <= c.k) count++;
      }
      const formula = c.side === 'ge' ? binomGE(c.n, c.k, c.q) : binomLE(c.n, c.k, c.q);
      const se = Math.sqrt((formula * (1 - formula)) / RUNS);
      expect(Math.abs(count / RUNS - formula)).toBeLessThan(Z * se);
    });
  }
});

describe('chalkLines', () => {
  it('honest line is looks x posted rate, crooked line is looks x gaff rate, for every device and gaff', () => {
    for (const [d, g] of pairs) {
      for (const looks of [0, 1, 7, 50, 100]) {
        const c = chalkLines(d, g, looks);
        expect(c.honest).toBeCloseTo((looks * DEVICES[d].posted.num) / DEVICES[d].posted.den, 12);
        expect(c.crooked).toBeCloseTo((looks * gaffOf(d, g).rate.num) / gaffOf(d, g).rate.den, 12);
        if (looks > 0) expect(c.crooked > c.honest).toBe(DEVICES[d].houseLikesHit);
      }
    }
  });

  it('spot values: 60 looks at a tapped die, 20 looks at a short drum', () => {
    const die = chalkLines('die', 'tapped', 60);
    expect(die.honest).toBeCloseTo(10, 12);
    expect(die.crooked).toBeCloseTo(16.8, 12);
    const drum = chalkLines('drum', 'short', 20);
    expect(drum.honest).toBeCloseTo(5, 12);
    expect(drum.crooked).toBeCloseTo(2, 12);
  });

  it('the stack of a simulated table averages its own line (die/loaded, 50 looks, 20,000 tables each way)', () => {
    const TABLES = 20_000;
    const looks = 50;
    const c = chalkLines('die', 'loaded', looks);
    for (const [q, line] of [
      [p(DEVICES.die.posted), c.honest],
      [p(gaffOf('die', 'loaded').rate), c.crooked],
    ] as const) {
      const rng = makeRng(77 + Math.round(q * 1000));
      let sum = 0;
      for (let t = 0; t < TABLES; t++) for (let i = 0; i < looks; i++) if (rng.u() < q) sum++;
      const se = Math.sqrt((looks * q * (1 - q)) / TABLES);
      expect(Math.abs(sum / TABLES - line)).toBeLessThan(Z * se);
    }
  });
});

/** Bayes' rule written out with plain likelihoods (no logs), independent of odds.ts. */
function directPosterior(d: DeviceId, g: string, prior: Rate, looks: number, hits: number, tool: null | { positive: boolean }): number {
  const pr = prior.num / prior.den;
  const p0 = DEVICES[d].posted.num / DEVICES[d].posted.den;
  const r = gaffOf(d, g).rate;
  const p1 = r.num / r.den;
  let l1 = p1 ** hits * (1 - p1) ** (looks - hits);
  let l0 = p0 ** hits * (1 - p0) ** (looks - hits);
  if (tool) {
    const t = DEVICES[d].tool;
    const a = t.catches.num / t.catches.den;
    const b = t.criesWolf.num / t.criesWolf.den;
    l1 *= tool.positive ? a : 1 - a;
    l0 *= tool.positive ? b : 1 - b;
  }
  return (pr * l1) / (pr * l1 + (1 - pr) * l0);
}

describe('posterior', () => {
  it('equals a direct Bayes computation for every device, gaff, prior and tool reading', () => {
    const priors: Rate[] = [
      { num: 1, den: 2 },
      { num: 3, den: 4 },
      { num: 1, den: 4 },
      { num: 1, den: 5 },
    ];
    const tools = [null, { positive: true }, { positive: false }];
    for (const [d, g] of pairs) {
      for (const prior of priors) {
        for (const tool of tools) {
          for (const looks of [0, 1, 5, 12, 40]) {
            for (const hits of [0, Math.floor(looks / 3), Math.floor(looks / 2), looks]) {
              const got = posterior(d, g, prior, looks, hits, tool);
              expect(Math.abs(got - directPosterior(d, g, prior, looks, hits, tool))).toBeLessThan(1e-12);
            }
          }
        }
      }
    }
  });

  it('with nothing on the table, the posterior is the prior', () => {
    expect(posterior('coin', 'heavy', { num: 1, den: 2 }, 0, 0, null)).toBeCloseTo(0.5, 14);
    expect(posterior('wheel', 'tilt', { num: 1, den: 5 }, 0, 0, null)).toBeCloseTo(0.2, 14);
    expect(posterior('coin', 'shaved', { num: 3, den: 4 }, 0, 0, null)).toBeCloseTo(0.75, 14);
  });

  it('is calibrated: among simulated tables showing the same evidence, the rigged share matches it (200,000 tables each)', () => {
    const TABLES = 200_000;
    const setups: { d: DeviceId; g: string; prior: Rate; looks: number; useTool: boolean }[] = [
      { d: 'coin', g: 'heavy', prior: { num: 1, den: 2 }, looks: 10, useTool: false },
      { d: 'die', g: 'tapped', prior: { num: 1, den: 5 }, looks: 20, useTool: true },
      { d: 'drum', g: 'short', prior: { num: 1, den: 2 }, looks: 15, useTool: true },
    ];
    for (const s of setups) {
      const rng = makeRng(4242 + s.looks);
      const pr = p(s.prior);
      const q0 = p(DEVICES[s.d].posted);
      const q1 = p(gaffOf(s.d, s.g).rate);
      const t = DEVICES[s.d].tool;
      // bucket by (hits, tool reading)
      const seen = new Map<string, { n: number; rigged: number; hits: number; tool: null | { positive: boolean } }>();
      for (let i = 0; i < TABLES; i++) {
        const rigged = rng.u() < pr;
        const q = rigged ? q1 : q0;
        let h = 0;
        for (let j = 0; j < s.looks; j++) if (rng.u() < q) h++;
        const tool = s.useTool ? { positive: rng.u() < p(rigged ? t.catches : t.criesWolf) } : null;
        const key = `${h}/${tool ? tool.positive : '-'}`;
        const b = seen.get(key) ?? { n: 0, rigged: 0, hits: h, tool };
        b.n++;
        if (rigged) b.rigged++;
        seen.set(key, b);
      }
      let checked = 0;
      for (const b of seen.values()) {
        if (b.n < 500) continue;
        const post = posterior(s.d, s.g, s.prior, s.looks, b.hits, b.tool);
        const se = Math.sqrt((post * (1 - post)) / b.n);
        expect(Math.abs(b.rigged / b.n - post)).toBeLessThan(Z * se + 1e-9);
        checked++;
      }
      expect(checked).toBeGreaterThan(4);
    }
  });
});

describe('sayProb', () => {
  it('says "about k times in 10" from 0.45 up, and "about 1 time in n" below', () => {
    expect(sayProb(0.45)).toEqual({ kind: 'tenths', k: 5 });
    expect(sayProb(0.4499)).toEqual({ kind: 'oneIn', n: 2 });
    expect(sayProb(0.5)).toEqual({ kind: 'tenths', k: 5 });
    expect(sayProb(0.64)).toEqual({ kind: 'tenths', k: 6 });
    expect(sayProb(0.94)).toEqual({ kind: 'tenths', k: 9 });
    expect(sayProb(0.96)).toEqual({ kind: 'tenths', k: 10 });
    expect(sayProb(1)).toEqual({ kind: 'tenths', k: 10 });
  });

  it('rounds 1/prob to the nearest whole number', () => {
    expect(sayProb(56 / 1024)).toEqual({ kind: 'oneIn', n: 18 });
    expect(sayProb(0.3503892816)).toEqual({ kind: 'oneIn', n: 3 });
    expect(sayProb(0.1)).toEqual({ kind: 'oneIn', n: 10 });
    expect(sayProb(0.3)).toEqual({ kind: 'oneIn', n: 3 });
    expect(sayProb(0.44)).toEqual({ kind: 'oneIn', n: 2 });
    expect(sayProb(1 / 1000)).toEqual({ kind: 'oneIn', n: 1000 });
  });

  it('never says less than "1 time in 2", never divides by zero', () => {
    expect(sayProb(0)).toEqual({ kind: 'oneIn', n: 1e9 });
    expect(sayProb(1e-15)).toEqual({ kind: 'oneIn', n: 1e9 });
    for (let x = 0; x < 0.45; x += 0.001) {
      const s = sayProb(x);
      expect(s.kind).toBe('oneIn');
      if (s.kind === 'oneIn') expect(s.n).toBeGreaterThanOrEqual(2);
    }
    for (let x = 0.45; x <= 1; x += 0.001) {
      const s = sayProb(x);
      expect(s.kind).toBe('tenths');
      if (s.kind === 'tenths') {
        expect(s.k).toBeGreaterThanOrEqual(1);
        expect(s.k).toBeLessThanOrEqual(10);
      }
    }
  });
});

describe('explain: the line after a stamp', () => {
  it('spec example 1: stamped RIGGED on a fair coin with 8 heads in 10 -> "a fair coin gives 8 or more heads in 10 about 1 time in 18"', () => {
    const e = explain('coin', 'heavy', false, 'rigged', 10, 8);
    expect(e).not.toBeNull();
    expect(e!.as).toBe('fair');
    expect(e!.side).toBe('ge');
    expect(Math.abs(e!.prob - 56 / 1024)).toBeLessThan(1e-12);
    expect(e!.say).toEqual({ kind: 'oneIn', n: 18 });
    expect([e!.device, e!.gaff, e!.looks, e!.hits]).toEqual(['coin', 'heavy', 10, 8]);
  });

  it('spec example 2: stamped FAIR on a heavy coin with 6 heads in 10 -> "a heavy coin gives 6 or fewer heads in 10 about 1 time in 3"', () => {
    const e = explain('coin', 'heavy', true, 'fair', 10, 6);
    expect(e).not.toBeNull();
    expect(e!.as).toBe('rigged');
    expect(e!.side).toBe('le');
    expect(Math.abs(e!.prob - exactTail(10, 6, 70, 100, 'le'))).toBeLessThan(1e-12);
    expect(e!.say).toEqual({ kind: 'oneIn', n: 3 });
  });

  it('a right stamp talks about the other kind of table: how close it was', () => {
    // Right RIGGED on a heavy coin, 8 in 10: how often a fair coin gives 8 or more.
    const a = explain('coin', 'heavy', true, 'rigged', 10, 8)!;
    expect([a.as, a.side]).toEqual(['fair', 'ge']);
    expect(Math.abs(a.prob - 56 / 1024)).toBeLessThan(1e-12);
    // Right FAIR on a fair coin, 4 in 10: how often a heavy coin gives 4 or fewer.
    const b = explain('coin', 'heavy', false, 'fair', 10, 4)!;
    expect([b.as, b.side]).toEqual(['rigged', 'le']);
    expect(Math.abs(b.prob - exactTail(10, 4, 70, 100, 'le'))).toBeLessThan(1e-12);
  });

  it('flips the side for the drum, slots and shell, where a rigged table hits LESS', () => {
    // Wrong RIGGED on a fair drum with 2 of yours in 20: a fair drum gives 2 or FEWER ...
    const drum = explain('drum', 'short', false, 'rigged', 20, 2)!;
    expect([drum.as, drum.side]).toEqual(['fair', 'le']);
    expect(Math.abs(drum.prob - exactTail(20, 2, 5, 20, 'le'))).toBeLessThan(1e-12);
    expect(drum.say).toEqual({ kind: 'oneIn', n: 11 });
    // Wrong FAIR on a short drum with 5 of yours in 20: a short drum gives 5 or MORE ...
    const drum2 = explain('drum', 'short', true, 'fair', 20, 5)!;
    expect([drum2.as, drum2.side]).toEqual(['rigged', 'ge']);
    expect(Math.abs(drum2.prob - exactTail(20, 5, 10, 100, 'ge'))).toBeLessThan(1e-12);
    // Wrong RIGGED on a fair slot machine, 2 lines in 25.
    const slots = explain('slots', 'tight', false, 'rigged', 25, 2)!;
    expect([slots.as, slots.side]).toEqual(['fair', 'le']);
    expect(Math.abs(slots.prob - exactTail(25, 2, 1, 5, 'le'))).toBeLessThan(1e-12);
    // Right RIGGED on a palmed shell game, 4 wins in 30: how often a fair one gives 4 or fewer.
    const shell = explain('shell', 'palmed', true, 'rigged', 30, 4)!;
    expect([shell.as, shell.side]).toEqual(['fair', 'le']);
    expect(Math.abs(shell.prob - exactTail(30, 4, 1, 3, 'le'))).toBeLessThan(1e-12);
  });

  it('for every device, truth and stamp: who it talks about, which side, and the exact tail', () => {
    const verdicts: Verdict[] = ['fair', 'rigged'];
    for (const [d, g] of pairs) {
      const posted = DEVICES[d].posted;
      const gr = gaffOf(d, g).rate;
      for (const rigged of [false, true]) {
        for (const stamp of verdicts) {
          for (const [looks, hits] of [
            [1, 0],
            [1, 1],
            [12, 3],
            [30, 9],
          ] as const) {
            const e = explain(d, g, rigged, stamp, looks, hits)!;
            const truth: Verdict = rigged ? 'rigged' : 'fair';
            const correct = truth === stamp;
            const as: Verdict = correct ? (stamp === 'rigged' ? 'fair' : 'rigged') : truth;
            // "toward the stamp": more hits when the House likes hits and the stamp is RIGGED, etc.
            const side = (stamp === 'rigged') === DEVICES[d].houseLikesHit ? 'ge' : 'le';
            expect(e.as).toBe(as);
            expect(e.side).toBe(side);
            const r = as === 'rigged' ? gr : posted;
            expect(Math.abs(e.prob - exactTail(looks, hits, r.num, r.den, side))).toBeLessThan(1e-12);
            expect(e.say).toEqual(sayProb(e.prob));
            expect(tail(d, g, as, stamp, looks, hits)).toEqual({ prob: e.prob, side });
          }
        }
      }
    }
  });

  it('returns null when nothing was watched', () => {
    for (const [d, g] of pairs) {
      for (const rigged of [false, true]) {
        expect(explain(d, g, rigged, 'fair', 0, 0)).toBeNull();
        expect(explain(d, g, rigged, 'rigged', 0, 0)).toBeNull();
      }
      expect(liveLine(d, g, 0, 0)).toBeNull();
    }
  });

  it('liveLine is the first kind of line, live: how often an honest table gives this, toward rigged', () => {
    const a = liveLine('coin', 'heavy', 10, 8)!;
    expect([a.as, a.side]).toEqual(['fair', 'ge']);
    expect(Math.abs(a.prob - 56 / 1024)).toBeLessThan(1e-12);
    expect(a.say).toEqual({ kind: 'oneIn', n: 18 });
    const b = liveLine('shell', 'slow', 30, 6)!;
    expect([b.as, b.side]).toEqual(['fair', 'le']);
    expect(Math.abs(b.prob - exactTail(30, 6, 1, 3, 'le'))).toBeLessThan(1e-12);
    // It is exactly what explain says to a player who stamps RIGGED on a fair table.
    for (const [d, g] of pairs) expect(liveLine(d, g, 25, 7)).toEqual(explain(d, g, false, 'rigged', 25, 7));
  });
});
