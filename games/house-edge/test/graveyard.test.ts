/* Graveyard Shift (milestone B5): the rules agree with spikes/house-edge-balance/balance.py.

   - The constants are the script's (balance.json "graveyard"): change the script, rerun it, then the
     code. This test fails until both say the same.
   - The case generator follows the script's distribution: every device equally often, the subtle
     gaff with chance min(1, k / ramp) at case k, tips drawn from the script's list.
   - The reducer's shift: a correct stamp tops the candle up (never past full), a wrong one costs a
     finger, no restarts, done with the last finger.
   - The simulated players in src/rules/players.ts, playing shifts through the real reducer, score what
     the script says. Sample: 1,500 shifts per player against the script's 3,000. Cases cleared has a
     spread of about 12 for the careful player, so the SE of the difference is about
     12 * sqrt(1/1500 + 1/3000) = 0.38 and a tolerance of 1.5 cases is about 4 SE. The test also checks
     its own margin is at least 3 SE from the TS sample's spread. */
import { describe, expect, it } from 'vitest';
import balance from '../../../spikes/house-edge-balance/balance.json';
import { DEVICE_IDS, DEVICES, p } from '../src/rules/props';
import { dailySeed, GRAVEYARD, shiftCase } from '../src/rules/graveyard';
import { apply, cloneRun, isRigged, isRunState, marks, newShift, type RunState } from '../src/rules/run';
import { playShift, simulateShift, type PlayerId } from '../src/rules/players';
import { makeRng } from '@short/kit';

interface GyPlayer {
  mean: number;
  median: number;
}
const gy = (balance as unknown as {
  graveyard: { fingers: number; candle: number; topup: number; ramp: number; priors: number[]; reserve: number; players: Record<string, GyPlayer> };
}).graveyard;

const SCRIPT_SHIFTS = 3000;
const SHIFTS = 1500;
const TOL = 1.5;

describe('Graveyard Shift: the constants are the script’s', () => {
  it('fingers, candle, top-up, ramp, reserve and tips', () => {
    expect(GRAVEYARD.fingers).toBe(gy.fingers);
    expect(GRAVEYARD.candle).toBe(gy.candle);
    expect(GRAVEYARD.topup).toBe(gy.topup);
    expect(GRAVEYARD.ramp).toBe(gy.ramp);
    expect(GRAVEYARD.reserve).toBe(gy.reserve);
    expect(GRAVEYARD.priors.map(p)).toEqual(gy.priors);
  });
});

describe('Graveyard Shift: the case generator', () => {
  it('is a function of the seed and the case index alone', () => {
    for (let k = 0; k < 50; k++) expect(shiftCase(7, k)).toEqual(shiftCase(7, k));
    expect([0, 1, 2, 3, 4].map((k) => shiftCase(7, k))).not.toEqual([0, 1, 2, 3, 4].map((k) => shiftCase(8, k)));
  });

  it('draws every device about equally, and tips from the list', () => {
    const N = 7000;
    const dev = new Map<string, number>();
    const tip = new Map<string, number>();
    for (let i = 0; i < N; i++) {
      const c = shiftCase(1000 + i, i % 40);
      dev.set(c.device, (dev.get(c.device) ?? 0) + 1);
      tip.set(`${c.prior.num}/${c.prior.den}`, (tip.get(`${c.prior.num}/${c.prior.den}`) ?? 0) + 1);
      expect(c.tip).toBe(p(c.prior) !== 0.5);
    }
    expect([...dev.keys()].sort()).toEqual([...DEVICE_IDS].sort());
    for (const n of dev.values()) expect(Math.abs(n - N / 7)).toBeLessThan(5 * Math.sqrt((N / 7) * (6 / 7))); // 5 SE
    expect(Math.abs((tip.get('1/2') ?? 0) - N / 2)).toBeLessThan(5 * Math.sqrt(N / 4));
    expect(Math.abs((tip.get('1/4') ?? 0) - N / 4)).toBeLessThan(5 * Math.sqrt((N * 3) / 16));
    expect(Math.abs((tip.get('3/4') ?? 0) - N / 4)).toBeLessThan(5 * Math.sqrt((N * 3) / 16));
  });

  it('makes the subtle gaff more likely as the shift goes on: never at first, always from the ramp', () => {
    const subtleAt = (k: number, n = 3000) => {
      let s = 0;
      for (let i = 0; i < n; i++) {
        const c = shiftCase(50_000 + i, k);
        if (DEVICES[c.device].gaffs[1].id === c.gaff) s++;
        else expect(c.gaff).toBe(DEVICES[c.device].gaffs[0].id);
      }
      return s / n;
    };
    expect(subtleAt(0)).toBe(0);
    expect(subtleAt(GRAVEYARD.ramp)).toBe(1);
    expect(subtleAt(GRAVEYARD.ramp + 13)).toBe(1);
    const half = GRAVEYARD.ramp / 2;
    expect(Math.abs(subtleAt(half) - 0.5)).toBeLessThan(5 * Math.sqrt(0.25 / 3000));
  });

  it('gives the same seed for the same date, a different one for the next day', () => {
    expect(dailySeed(2026, 12, 16)).toBe(dailySeed(2026, 12, 16));
    expect(dailySeed(2026, 12, 16)).not.toBe(dailySeed(2026, 12, 17));
  });
});

/** Plays one case: n looks, then the verdict. */
function stampCase(s: RunState, looks: number, verdict: 'fair' | 'rigged'): void {
  for (let i = 0; i < looks; i++) apply(s, { type: 'look' });
  apply(s, { type: 'stamp', verdict });
}

describe('Graveyard Shift: the reducer', () => {
  it('opens on its card with the full candle and two fingers', () => {
    const s = newShift(3);
    expect(s.mode).toBe('graveyard');
    expect([s.phase, s.wick, s.fingers, s.caseIndex]).toEqual(['nightIntro', GRAVEYARD.candle, GRAVEYARD.fingers, 0]);
    expect(s.current).toMatchObject(shiftCase(3, 0));
    expect(s.current.toolAllowed).toBe(true);
    expect(isRunState(s)).toBe(true);
  });

  it('tops the candle up after a correct stamp, never past full, and moves on to case k + 1', () => {
    const s = newShift(5);
    apply(s, { type: 'next' });
    stampCase(s, 10, isRigged(s) ? 'rigged' : 'fair');
    expect(s.wick).toBe(GRAVEYARD.candle); // 110 + 40, capped
    expect(s.fingers).toBe(GRAVEYARD.fingers);
    apply(s, { type: 'next' });
    expect([s.phase, s.caseIndex]).toEqual(['case', 1]);
    expect(s.current).toMatchObject(shiftCase(5, 1));
    stampCase(s, 100, isRigged(s) ? 'rigged' : 'fair');
    expect(s.wick).toBe(GRAVEYARD.candle - 100 + GRAVEYARD.topup);
  });

  it('takes a finger for a wrong stamp, adds no wick, never restarts, and ends with the last finger', () => {
    const s = newShift(9);
    apply(s, { type: 'next' });
    for (let f = GRAVEYARD.fingers; f > 0; f--) {
      const before = s.wick;
      stampCase(s, 3, isRigged(s) ? 'fair' : 'rigged');
      expect(s.wick).toBe(before - 3);
      expect(s.fingers).toBe(f - 1);
      const ev = apply(s, { type: 'next' });
      if (f > 1) expect(s.phase).toBe('case');
      else expect(ev).toEqual([{ type: 'done' }]);
    }
    expect([s.phase, s.restarts, marks(s), s.log.length]).toEqual(['done', 0, 0, GRAVEYARD.fingers]);
    expect(apply(s, { type: 'next' })).toEqual([]);
  });

  it('reloads to the same shift: a saved copy plays on identically', () => {
    const a = newShift(21);
    const rng = makeRng(1);
    playShift(a, 'steady', rng, 6);
    const b = cloneRun(a);
    expect(isRunState(JSON.parse(JSON.stringify(b)))).toBe(true);
    const ra = makeRng(2);
    const rb = makeRng(2);
    playShift(a, 'steady', ra);
    playShift(b, 'steady', rb);
    expect(b).toEqual(a);
  });
});

describe('Graveyard Shift: the simulated players score what the script says', () => {
  const ids: [PlayerId, string][] = [
    ['careful', 'careful (stops at 95% sure, uses tools)'],
    ['steady', 'steady (stops at 90% sure, uses tools)'],
    ['hasty', 'hasty (stops at 75% sure)'],
  ];
  const results = new Map<PlayerId, number[]>();
  for (const [id] of ids) results.set(id, Array.from({ length: SHIFTS }, (_, i) => simulateShift(700_001 + i, id).score));

  it.each(ids)('%s: mean cases cleared within %s of balance.json', (id, name) => {
    const sc = results.get(id)!;
    const mean = sc.reduce((a, b) => a + b, 0) / sc.length;
    const sd = Math.sqrt(sc.reduce((a, b) => a + (b - mean) ** 2, 0) / (sc.length - 1));
    const se = sd * Math.sqrt(1 / SHIFTS + 1 / SCRIPT_SHIFTS);
    expect(TOL).toBeGreaterThanOrEqual(3 * se);
    expect(Math.abs(mean - gy.players[name]!.mean)).toBeLessThan(TOL);
  });

  it('meets the spec’s targets: careful clears 15 to 25, hasty under 8, careful beats steady', () => {
    const mean = (id: PlayerId) => results.get(id)!.reduce((a, b) => a + b, 0) / SHIFTS;
    expect(mean('careful')).toBeGreaterThanOrEqual(15);
    expect(mean('careful')).toBeLessThanOrEqual(25);
    expect(mean('hasty')).toBeLessThan(8);
    expect(mean('careful')).toBeGreaterThan(mean('steady'));
  });
});
