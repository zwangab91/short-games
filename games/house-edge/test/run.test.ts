/* The reducer in src/rules/run.ts against docs/games/01-house-edge.md section 3 (one describe per
   rule), plus illegal actions, determinism, the phase flow, cosmetic consistency, the reveal jar,
   and save / reload / continue. Statistical checks use the Second Guess pattern: the stated rate
   against a seeded simulation, within 4.2 standard errors. Every seed is fixed. */
import { describe, expect, it } from 'vitest';
import { createSave, makeRng, memoryKV } from '@short/kit';
import { NIGHT_COUNT, NIGHTS, nightSpec } from '../src/rules/campaign';
import { posterior } from '../src/rules/odds';
import { DEVICE_IDS, DEVICES, hitRate, p, RESTART_FINGERS, START_FINGERS, WATCH_COST, type DeviceId } from '../src/rules/props';
import {
  apply,
  cloneRun,
  cosmeticAt,
  cosmeticFor,
  isRigged,
  isRunState,
  jarRounds,
  legal,
  longRun,
  marks,
  newRun,
  trueRate,
  type Action,
  type Phase,
  type RunEvent,
  type RunState,
  type Verdict,
} from '../src/rules/run';

const Z = 4.2;
const LOOK: Action = { type: 'look' };
const TOOL: Action = { type: 'tool' };
const NEXT: Action = { type: 'next' };
const stamp = (verdict: Verdict): Action => ({ type: 'stamp', verdict });
const truthOf = (s: RunState): Verdict => (isRigged(s) ? 'rigged' : 'fair');
const wrongOf = (s: RunState): Verdict => (isRigged(s) ? 'fair' : 'rigged');

/** The state as plain data (the reducer's internal stream cache is not part of it). */
const snap = (s: RunState): string => JSON.stringify(s);

/** In case `caseIndex` of `night`, having stamped the earlier cases FAIR without watching.
    At most three wrong stamps from five fingers, so this never triggers a restart. */
function atCase(seed: number, night: number, caseIndex: number): RunState {
  const s = newRun(seed, { night });
  apply(s, NEXT);
  for (let i = 0; i < caseIndex; i++) {
    apply(s, stamp('fair'));
    apply(s, NEXT);
  }
  if (s.phase !== 'case' || s.caseIndex !== caseIndex || s.attempt !== 0) throw new Error('atCase did not reach the case');
  return s;
}

/** Applies `action` while `cond` holds, at most `max` times: a broken reducer fails the test instead of hanging it. */
function applyWhile(s: RunState, cond: (s: RunState) => boolean, action: Action, max = 1000): void {
  for (let i = 0; cond(s); i++) {
    if (i >= max) throw new Error(`condition still true after ${max} x ${action.type}`);
    apply(s, action);
  }
}

/** `observed` successes in `n` trials is within 4.2 standard errors of `rate` (exact when the rate is 0 or 1). */
function within(observed: number, n: number, rate: number): boolean {
  if (n <= 0) return false;
  if (rate === 0 || rate === 1) return observed === n * rate;
  const se = Math.sqrt((rate * (1 - rate)) / n);
  return Math.abs(observed / n - rate) < Z * se;
}

type Policy = (s: RunState) => Action;

/** Uses the tool when it may, watches up to `cap` rounds, then stamps whichever answer is likelier. */
const sensible =
  (cap: number): Policy =>
  (s) => {
    if (s.phase !== 'case') return NEXT;
    const c = s.current;
    const can = legal(s);
    if (can.tool) return TOOL;
    if (can.look && c.looks < cap) return LOOK;
    return stamp(posterior(c.device, c.gaff, c.prior, c.looks, c.hits, c.tool) > 0.5 ? 'rigged' : 'fair');
  };
/** Knows the truth: never loses a finger. */
const oracle: Policy = (s) => (s.phase === 'case' ? stamp(truthOf(s)) : NEXT);

interface Trace {
  actions: Action[];
  events: RunEvent[][];
  /** State after each action. */
  states: string[];
  /** Phase before each action. */
  phases: Phase[];
}

/** Plays until the campaign is done, or `maxSteps` actions (a whole campaign takes under 700 with
    the policies here; the cap keeps a broken reducer that never finishes from eating the heap). */
function drive(s: RunState, policy: Policy, beforeEach?: (s: RunState) => void, maxSteps = 5_000): Trace {
  const t: Trace = { actions: [], events: [], states: [], phases: [] };
  for (let i = 0; i < maxSteps && s.phase !== 'done'; i++) {
    beforeEach?.(s);
    const a = policy(s);
    t.phases.push(s.phase);
    t.actions.push(a);
    t.events.push(apply(s, a));
    t.states.push(snap(s));
  }
  return t;
}

const allEvents = (t: Trace): RunEvent[] => t.events.flat();

/* -------------------------------------------------------------- cosmetic helpers */

const DOMAIN: Record<DeviceId, number[]> = {
  coin: [0, 1],
  die: [1, 2, 3, 4, 5, 6],
  cards: range(52),
  wheel: range(12),
  drum: range(20),
  slots: range(216),
  shell: range(9),
};
function range(n: number): number[] {
  return Array.from({ length: n }, (_, i) => i);
}

/** Does this cosmetic detail show a hit exactly when the round hit? (cosmeticFor's documented encoding) */
function showsHit(device: DeviceId, x: number): boolean {
  switch (device) {
    case 'coin':
      return x === 0; // heads
    case 'die':
      return x === 6;
    case 'cards':
      return x % 13 >= 9; // ten, jack, queen, king
    case 'wheel':
      return x <= 2; // the House's three pockets
    case 'drum':
      return x <= 4; // your five balls
    case 'slots': {
      const a = Math.floor(x / 36);
      const b = Math.floor(x / 6) % 6;
      const c = x % 6;
      return a === b && b === c;
    }
    case 'shell':
      return Math.floor(x / 3) === x % 3; // pea under the picked shell
  }
}

const allowed = (device: DeviceId, hit: boolean): number[] => DOMAIN[device].filter((x) => showsHit(device, x) === hit);

/** Each allowed value within 4.2 SE of 1/K of the draws, and nothing outside the allowed set. */
function expectUniform(counts: Map<number, number>, cats: number[], label: string): void {
  let n = 0;
  for (const [x, c] of counts) {
    expect(cats.includes(x), `${label}: unexpected value ${x}`).toBe(true);
    n += c;
  }
  const q = 1 / cats.length;
  for (const x of cats) {
    const c = counts.get(x) ?? 0;
    expect(within(c, n, q), `${label}: value ${x} seen ${c} times in ${n}, expected ${(n * q).toFixed(0)}`).toBe(true);
  }
}

/* --------------------------------------------- shared data: many watched rounds at every gaff */

/** One case per device/gaff, preferring a 1-in-2 prior so both truths are well sampled. */
const LOCATIONS: { device: DeviceId; gaff: string; night: number; caseIndex: number }[] = (() => {
  const out: { device: DeviceId; gaff: string; night: number; caseIndex: number; dist: number }[] = [];
  for (const n of NIGHTS) {
    n.cases.forEach((k, caseIndex) => {
      const dist = Math.abs(p(k.prior) - 0.5);
      const prev = out.find((o) => o.device === k.device && o.gaff === k.gaff);
      if (!prev) out.push({ device: k.device, gaff: k.gaff, night: n.night, caseIndex, dist });
      else if (dist < prev.dist) Object.assign(prev, { night: n.night, caseIndex, dist });
    });
  }
  return out;
})();

const STAT_SEEDS = 300;
const STAT_LOOKS = 60;

interface RoundStats {
  device: DeviceId;
  gaff: string;
  /** index 0 fair, 1 rigged */
  rounds: [number, number];
  hits: [number, number];
  afterHit: [number, number];
  hitAfterHit: [number, number];
  afterMiss: [number, number];
  hitAfterMiss: [number, number];
  cosmetics: { hit: boolean; x: number }[];
  inconsistent: number;
  cosmeticMismatch: number;
}

let statsCache: RoundStats[] | null = null;
/** STAT_SEEDS tables at each of the 14 gaffs, STAT_LOOKS rounds each: 252,000 rounds in all. */
function roundStats(): RoundStats[] {
  if (statsCache) return statsCache;
  statsCache = LOCATIONS.map(({ device, gaff, night, caseIndex }) => {
    const st: RoundStats = {
      device,
      gaff,
      rounds: [0, 0],
      hits: [0, 0],
      afterHit: [0, 0],
      hitAfterHit: [0, 0],
      afterMiss: [0, 0],
      hitAfterMiss: [0, 0],
      cosmetics: [],
      inconsistent: 0,
      cosmeticMismatch: 0,
    };
    for (let seed = 1; seed <= STAT_SEEDS; seed++) {
      const s = atCase(seed * 7919 + night, night, caseIndex);
      const t = isRigged(s) ? 1 : 0;
      let prev: boolean | null = null;
      for (let i = 0; i < STAT_LOOKS; i++) {
        const ev = apply(s, LOOK)[0];
        if (!ev || ev.type !== 'looked') throw new Error('look failed');
        st.rounds[t]++;
        if (ev.hit) st.hits[t]++;
        if (prev === true) {
          st.afterHit[t]++;
          if (ev.hit) st.hitAfterHit[t]++;
        } else if (prev === false) {
          st.afterMiss[t]++;
          if (ev.hit) st.hitAfterMiss[t]++;
        }
        prev = ev.hit;
        st.cosmetics.push({ hit: ev.hit, x: ev.cosmetic });
        if (showsHit(device, ev.cosmetic) !== ev.hit || !DOMAIN[device].includes(ev.cosmetic)) st.inconsistent++;
        // The view can re-derive what it showed from the state alone (after a reload, say).
        if (cosmeticAt(s, i, ev.hit) !== ev.cosmetic) st.cosmeticMismatch++;
      }
    }
    return st;
  });
  return statsCache;
}

/* ============================================================== section 3, one rule each */

describe('rule 1: a case is rigged with the probability on its tip slip (1 in 2 without one), drawn once', () => {
  it('rigged frequency matches the prior: Night 1 (1/2), Night 5 (3/4, 1/4, 3/4, 1/4), Night 7 (1/5); 3,000 seeds per night', () => {
    const SEEDS = 3000;
    for (const night of [1, 5, 7]) {
      const spec = nightSpec(night);
      const rigged = spec.cases.map(() => 0);
      for (let seed = 1; seed <= SEEDS; seed++) {
        const s = newRun(seed, { night });
        apply(s, NEXT);
        for (let ci = 0; ci < spec.cases.length; ci++) {
          if (isRigged(s)) rigged[ci]!++;
          apply(s, stamp('fair'));
          apply(s, NEXT);
        }
      }
      spec.cases.forEach((k, ci) => {
        expect(within(rigged[ci]!, SEEDS, p(k.prior)), `night ${night} case ${ci + 1}: ${rigged[ci]} rigged of ${SEEDS}, prior ${p(k.prior)}`).toBe(true);
      });
    }
  });

  it('every case without a tip slip has prior exactly 1 in 2, and the case state carries the prior of its spec', () => {
    for (const n of NIGHTS) {
      for (let ci = 0; ci < n.cases.length; ci++) {
        const k = n.cases[ci]!;
        if (!k.tip) expect(k.prior).toEqual({ num: 1, den: 2 });
        const s = atCase(5, n.night, ci);
        expect(s.current.prior).toEqual(k.prior);
        expect(s.current.tip).toBe(k.tip);
      }
    }
  });

  it('the truth is fixed when the case starts: watching and the tool never change it, and the stamp reveals that same truth (200 seeds)', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const s = atCase(seed, 2, 0);
      const truth = isRigged(s);
      for (let i = 0; i < 15; i++) {
        apply(s, LOOK);
        expect(isRigged(s)).toBe(truth);
      }
      apply(s, TOOL);
      expect(isRigged(s)).toBe(truth);
      const ev = apply(s, stamp('rigged'));
      expect(ev[0]).toEqual({ type: 'stamped', verdict: 'rigged', rigged: truth, correct: truth });
      expect(s.log.at(-1)!.rigged).toBe(truth);
      expect(isRigged(s)).toBe(truth); // still the same during the reveal
    }
  });

  it('the truth of a case does not depend on how earlier cases were played (40 seeds)', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const a = atCase(seed, 4, 0);
      apply(a, stamp('fair'));
      apply(a, NEXT);
      const b = atCase(seed, 4, 0);
      apply(b, TOOL);
      for (let i = 0; i < 30; i++) apply(b, LOOK);
      apply(b, stamp('rigged'));
      apply(b, NEXT);
      expect(a.caseIndex).toBe(1);
      expect(b.caseIndex).toBe(1);
      expect(isRigged(a)).toBe(isRigged(b));
    }
  });
});

describe('rule 2: each round is an independent draw at the posted rate (fair) or the gaff rate (rigged)', () => {
  it(`empirical hit rate is within ${Z} SE of the stated rate for every gaff, fair and rigged (${STAT_SEEDS} tables x ${STAT_LOOKS} rounds per gaff)`, () => {
    for (const st of roundStats()) {
      for (const t of [0, 1] as const) {
        const rate = hitRate(st.device, st.gaff, t === 1);
        const n = st.rounds[t];
        expect(n, `${st.device}/${st.gaff} ${t ? 'rigged' : 'fair'}: too few rounds`).toBeGreaterThan(2000);
        expect(
          within(st.hits[t], n, rate),
          `${st.device}/${st.gaff} ${t ? 'rigged' : 'fair'}: ${st.hits[t]} hits in ${n}, stated ${rate}`,
        ).toBe(true);
      }
    }
  });

  it('rounds are independent: the hit rate right after a hit and right after a miss both match the stated rate', () => {
    for (const st of roundStats()) {
      for (const t of [0, 1] as const) {
        const rate = hitRate(st.device, st.gaff, t === 1);
        const label = `${st.device}/${st.gaff} ${t ? 'rigged' : 'fair'}`;
        expect(within(st.hitAfterHit[t], st.afterHit[t], rate), `${label} after a hit: ${st.hitAfterHit[t]}/${st.afterHit[t]}`).toBe(true);
        expect(within(st.hitAfterMiss[t], st.afterMiss[t], rate), `${label} after a miss: ${st.hitAfterMiss[t]}/${st.afterMiss[t]}`).toBe(true);
      }
    }
  });

  it('nothing else influences outcomes: using the tool, when, and how earlier cases went leave the rounds unchanged (30 seeds)', () => {
    const hitsOf = (evs: RunEvent[][]): boolean[] => evs.flat().flatMap((e) => (e.type === 'looked' ? [e.hit] : []));
    for (let seed = 1; seed <= 30; seed++) {
      const plain = atCase(seed, 2, 1);
      const a = hitsOf(range(40).map(() => apply(plain, LOOK)));
      const toolFirst = atCase(seed, 2, 1);
      apply(toolFirst, TOOL);
      const b = hitsOf(range(40).map(() => apply(toolFirst, LOOK)));
      const toolMid = atCase(seed, 2, 1);
      const c1 = hitsOf(range(15).map(() => apply(toolMid, LOOK)));
      apply(toolMid, TOOL);
      const c2 = hitsOf(range(25).map(() => apply(toolMid, LOOK)));
      // Case 0 played very differently before reaching case 1.
      const other = newRun(seed, { night: 2 });
      apply(other, NEXT);
      apply(other, TOOL);
      for (let i = 0; i < 33; i++) apply(other, LOOK);
      apply(other, stamp('rigged'));
      apply(other, NEXT);
      const d = hitsOf(range(40).map(() => apply(other, LOOK)));
      expect(b).toEqual(a);
      expect([...c1, ...c2]).toEqual(a);
      expect(d).toEqual(a);
      expect(toolFirst.current.tool).toEqual(toolMid.current.tool);
    }
  });
});

describe('rule 3: watching one round costs 1 wick, and is not possible with 0 wick', () => {
  it('each look costs exactly 1; the last one says wickOut; a look at 0 wick does nothing', () => {
    const s = atCase(11, 1, 0);
    const budget = nightSpec(1).budget;
    expect(WATCH_COST).toBe(1);
    expect(s.wick).toBe(budget);
    let hits = 0;
    for (let i = 1; i <= budget; i++) {
      const ev = apply(s, LOOK);
      expect(ev[0]!.type).toBe('looked');
      if (ev[0]!.type === 'looked' && ev[0]!.hit) hits++;
      expect(s.wick).toBe(budget - i);
      expect(s.current.looks).toBe(i);
      expect(s.current.hits).toBe(hits);
      expect(ev.length).toBe(i === budget ? 2 : 1);
      if (i === budget) expect(ev[1]).toEqual({ type: 'wickOut' });
    }
    expect(legal(s).look).toBe(false);
    const before = snap(s);
    expect(apply(s, LOOK)).toEqual([]);
    expect(snap(s)).toBe(before);
  });
});

describe('rule 4: the tool, once per case, any time before the stamp, if wick covers its cost', () => {
  it('costs exactly its price and gives one reading; a second use does nothing', () => {
    for (const d of DEVICE_IDS) {
      const loc = LOCATIONS.find((l) => l.device === d && !(l.night === 1 && l.caseIndex === 0))!;
      const s = atCase(3, loc.night, loc.caseIndex);
      const w = s.wick;
      const ev = apply(s, TOOL);
      expect(ev).toHaveLength(1);
      expect(ev[0]!.type).toBe('toolRead');
      expect(s.wick).toBe(w - DEVICES[d].tool.cost);
      expect(s.current.tool).toEqual({ positive: (ev[0] as { positive: boolean }).positive });
      expect(legal(s).tool).toBe(false);
      const before = snap(s);
      expect(apply(s, TOOL)).toEqual([]);
      expect(snap(s)).toBe(before);
    }
  });

  it('works after watching, but not after the stamp', () => {
    const s = atCase(4, 2, 0);
    for (let i = 0; i < 20; i++) apply(s, LOOK);
    expect(apply(s, TOOL)[0]!.type).toBe('toolRead');
    const t = atCase(4, 2, 0);
    apply(t, stamp('fair'));
    expect(legal(t).tool).toBe(false);
    const before = snap(t);
    expect(apply(t, TOOL)).toEqual([]);
    expect(snap(t)).toBe(before);
  });

  it('needs wick at least its cost: refused one below, allowed at exactly the cost (which then says wickOut)', () => {
    const cost = DEVICES.die.tool.cost;
    const s = atCase(6, 2, 0);
    applyWhile(s, (x) => x.wick > cost - 1, LOOK);
    expect(s.wick).toBe(cost - 1);
    expect(legal(s).tool).toBe(false);
    const before = snap(s);
    expect(apply(s, TOOL)).toEqual([]);
    expect(snap(s)).toBe(before);

    const t = atCase(6, 2, 0);
    applyWhile(t, (x) => x.wick > cost, LOOK);
    expect(legal(t).tool).toBe(true);
    const ev = apply(t, TOOL);
    expect(ev.map((e) => e.type)).toEqual(['toolRead', 'wickOut']);
    expect(t.wick).toBe(0);
  });

  it('reads positive at the "catches" rate on rigged tables and the "cries wolf" rate on fair ones, every device (3,000 seeds each)', () => {
    const SEEDS = 3000;
    for (const d of DEVICE_IDS) {
      const loc = LOCATIONS.find((l) => l.device === d && !(l.night === 1 && l.caseIndex === 0))!;
      const n = [0, 0];
      const pos = [0, 0];
      for (let seed = 1; seed <= SEEDS; seed++) {
        const s = atCase(seed, loc.night, loc.caseIndex);
        const t = isRigged(s) ? 1 : 0;
        const ev = apply(s, TOOL)[0];
        if (!ev || ev.type !== 'toolRead') throw new Error('tool failed');
        n[t]!++;
        if (ev.positive) pos[t]!++;
      }
      const tool = DEVICES[d].tool;
      expect(within(pos[1]!, n[1]!, p(tool.catches)), `${d} rigged: ${pos[1]}/${n[1]} positive, catches ${p(tool.catches)}`).toBe(true);
      expect(within(pos[0]!, n[0]!, p(tool.criesWolf)), `${d} fair: ${pos[0]}/${n[0]} positive, cries wolf ${p(tool.criesWolf)}`).toBe(true);
    }
  });

  it('the reading is fixed for the case: the same whenever the tool is used (50 seeds)', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const a = atCase(seed, 3, 1);
      apply(a, TOOL);
      const b = atCase(seed, 3, 1);
      for (let i = 0; i < 25; i++) apply(b, LOOK);
      apply(b, TOOL);
      expect(b.current.tool).toEqual(a.current.tool);
    }
  });
});

describe('rule 5: a case ends only with a stamp; with no wick the player must still stamp every remaining case', () => {
  it('looking, the tool and "next" never end a case', () => {
    const s = atCase(8, 3, 0);
    apply(s, TOOL);
    for (let i = 0; i < 10; i++) apply(s, LOOK);
    const before = snap(s);
    expect(legal(s).next).toBe(false);
    expect(apply(s, NEXT)).toEqual([]);
    expect(snap(s)).toBe(before);
    expect(s.phase).toBe('case');
    expect(s.caseIndex).toBe(0);
    apply(s, stamp('fair'));
    expect(s.phase).toBe('reveal');
  });

  it('a candle burned out in case 1 leaves every later case to be stamped in the dark, and the night still clears', () => {
    const s = atCase(12, 1, 0);
    applyWhile(s, (x) => legal(x).look, LOOK);
    expect(s.wick).toBe(0);
    const n = nightSpec(1).cases.length;
    for (let ci = 0; ci < n; ci++) {
      expect(s.phase).toBe('case');
      expect(s.caseIndex).toBe(ci);
      const can = legal(s);
      expect([can.look, can.tool, can.stamp, can.next]).toEqual([false, false, true, false]);
      const before = snap(s);
      expect(apply(s, LOOK)).toEqual([]);
      expect(apply(s, TOOL)).toEqual([]);
      expect(apply(s, NEXT)).toEqual([]);
      expect(snap(s)).toBe(before);
      apply(s, stamp(truthOf(s)));
      expect(s.log.at(-1)!.dark).toBe(true);
      const ev = apply(s, NEXT);
      if (ci === n - 1) expect(ev).toEqual([{ type: 'nightCleared', night: 1, wickLeft: 0 }]);
    }
    expect(s.phase).toBe('nightCleared');
  });

  it('a stamp made with wick left is not marked dark', () => {
    const s = atCase(12, 1, 0);
    apply(s, LOOK);
    apply(s, stamp('fair'));
    expect(s.log.at(-1)!.dark).toBe(false);
  });
});

describe('rule 6: a wrong stamp removes one finger; the campaign starts with 5', () => {
  it('starts with 5 fingers', () => {
    expect(START_FINGERS).toBe(5);
    expect(newRun(1).fingers).toBe(5);
    expect(newRun(1, { night: 6 }).fingers).toBe(5);
  });

  it('a wrong stamp costs exactly one finger and says so; a right one costs nothing (100 seeds)', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const s = atCase(seed, 2, 0);
      const rigged = isRigged(s);
      const wrong = wrongOf(s);
      expect(apply(s, stamp(wrong))).toEqual([
        { type: 'stamped', verdict: wrong, rigged, correct: false },
        { type: 'fingerLost', left: 4 },
      ]);
      expect(s.fingers).toBe(4);
      apply(s, NEXT);
      const right = truthOf(s);
      expect(apply(s, stamp(right))).toEqual([{ type: 'stamped', verdict: right, rigged: isRigged(s), correct: true }]);
      expect(s.fingers).toBe(4);
      expect(marks(s)).toBe(1);
    }
  });

  it('the log records each stamp', () => {
    const s = atCase(21, 3, 1);
    apply(s, TOOL);
    for (let i = 0; i < 9; i++) apply(s, LOOK);
    const hits = s.current.hits;
    const rigged = isRigged(s);
    apply(s, stamp('rigged'));
    expect(s.log.at(-1)).toEqual({
      night: 3,
      attempt: 0,
      caseIndex: 1,
      device: 'cards',
      gaff: 'stacked',
      rigged,
      stamp: 'rigged',
      looks: 9,
      hits,
      usedTool: true,
      dark: false,
    });
  });
});

describe('rule 7: at 0 fingers the night restarts from its first case, 2 fingers, full candle, new truths; no game over', () => {
  /** Night 3 with one finger left: right stamps on cases 1 and 2 (spending wick), wrong on case 3. */
  function loseLastFinger(seed: number): { s: RunState; events: RunEvent[] } {
    const s = newRun(seed, { night: 3, fingers: 1 });
    apply(s, NEXT);
    apply(s, stamp(truthOf(s)));
    apply(s, NEXT);
    for (let i = 0; i < 20; i++) apply(s, LOOK);
    apply(s, stamp(truthOf(s)));
    apply(s, NEXT);
    apply(s, TOOL);
    const events = apply(s, stamp(wrongOf(s)));
    return { s, events };
  }

  it('losing the last finger, even on the last case, leads to a restart, not to the next night and not to the end', () => {
    const { s, events } = loseLastFinger(31);
    expect(events.at(-1)).toEqual({ type: 'fingerLost', left: 0 });
    expect(s.fingers).toBe(0);
    expect(s.phase).toBe('reveal');
    expect(legal(s).next).toBe(true);
    const logBefore = s.log.length;
    expect(apply(s, NEXT)).toEqual([{ type: 'nightRestart', night: 3 }]);
    expect(s.phase).toBe('nightRestart');
    expect(s.night).toBe(3);
    expect(s.attempt).toBe(1);
    expect(s.restarts).toBe(1);
    expect(s.caseIndex).toBe(0);
    expect(s.fingers).toBe(RESTART_FINGERS);
    expect(RESTART_FINGERS).toBe(2);
    expect(s.wick).toBe(nightSpec(3).budget);
    expect(s.current).toMatchObject({ device: 'drum', gaff: 'short', looks: 0, hits: 0, tool: null, stamp: null });
    expect(s.log.length).toBe(logBefore);
    expect(apply(s, NEXT)).toEqual([]);
    expect(s.phase).toBe('case');
    expect(legal(s)).toEqual({ look: true, tool: true, stamp: true, next: false });
  });

  it('restarts repeat as often as needed, counting attempts', () => {
    const s = newRun(77, { night: 2, fingers: 1 });
    apply(s, NEXT);
    for (let k = 1; k <= 4; k++) {
      // two wrong stamps take the two sewn-on fingers (one wrong stamp the first time round)
      for (let guard = 0; s.fingers > 0; guard++) {
        if (guard > 10) throw new Error('wrong stamps are not taking fingers');
        apply(s, stamp(wrongOf(s)));
        if (s.fingers > 0) apply(s, NEXT);
      }
      expect(apply(s, NEXT)).toEqual([{ type: 'nightRestart', night: 2 }]);
      expect(s.attempt).toBe(k);
      expect(s.restarts).toBe(k);
      expect(s.fingers).toBe(2);
      apply(s, NEXT);
    }
    expect(s.phase).toBe('case');
    expect(s.night).toBe(2);
  });

  it('a restarted night draws new truths and new rounds (attempt 1 differs from attempt 0 for some seeds; 200 seeds)', () => {
    let truthDiffers = 0;
    let roundsDiffer = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const first = atCase(seed, 4, 0);
      const t0 = isRigged(first);
      const r0 = range(20).map(() => (apply(first, LOOK)[0] as { hit: boolean }).hit);
      const s = newRun(seed, { night: 4, fingers: 1 });
      apply(s, NEXT);
      apply(s, stamp(wrongOf(s)));
      apply(s, NEXT);
      apply(s, NEXT);
      expect([s.attempt, s.caseIndex, s.phase]).toEqual([1, 0, 'case']);
      const t1 = isRigged(s);
      const r1 = range(20).map(() => (apply(s, LOOK)[0] as { hit: boolean }).hit);
      if (t0 !== t1) truthDiffers++;
      if (r0.join() !== r1.join()) roundsDiffer++;
    }
    // Independent draws: the truth flips about half the time (prior 1/2), and 20 rounds almost always differ.
    expect(within(truthDiffers, 200, 0.5)).toBe(true);
    expect(roundsDiffer).toBeGreaterThan(190);
  });

  it('after a restart of Night 1, its first case still has no tool (rule 10)', () => {
    const s = newRun(5, { night: 1, fingers: 1 });
    apply(s, NEXT);
    apply(s, stamp(wrongOf(s)));
    apply(s, NEXT);
    apply(s, NEXT);
    expect([s.attempt, s.caseIndex]).toEqual([1, 0]);
    expect(s.current.toolAllowed).toBe(false);
    expect(apply(s, TOOL)).toEqual([]);
  });
});

describe('rule 8: fingers carry between nights and do not grow back, except by rule 7', () => {
  it('two fingers lost on Night 1 are still missing on Night 2', () => {
    const s = newRun(13);
    apply(s, NEXT);
    apply(s, stamp(wrongOf(s)));
    apply(s, NEXT);
    apply(s, stamp(wrongOf(s)));
    apply(s, NEXT);
    apply(s, stamp(truthOf(s)));
    expect(apply(s, NEXT)[0]!.type).toBe('nightCleared');
    apply(s, NEXT);
    expect([s.night, s.phase, s.fingers]).toEqual([2, 'nightIntro', 3]);
  });

  it('over whole campaigns, fingers only ever go down, except to exactly 2 on a night restart (20 seeds)', () => {
    let restartsSeen = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const s = newRun(seed);
      let prev = s.fingers;
      const t = drive(s, sensible(10));
      t.states.forEach((json, i) => {
        const st = JSON.parse(json) as RunState;
        const restart = t.events[i]!.some((e) => e.type === 'nightRestart');
        if (restart) {
          expect(prev).toBe(0);
          expect(st.fingers).toBe(2);
          restartsSeen++;
        } else expect(st.fingers).toBeLessThanOrEqual(prev);
        prev = st.fingers;
      });
      expect(s.phase).toBe('done');
    }
    expect(restartsSeen).toBeGreaterThan(0);
  });
});

describe('rule 9: each night has its own wick budget; nothing carries over', () => {
  it('unused wick is gone at dawn, and a spent candle is full again the next night', () => {
    const saver = newRun(14);
    apply(saver, NEXT);
    for (let i = 0; i < 3; i++) {
      apply(saver, stamp(truthOf(saver)));
      apply(saver, NEXT);
    }
    expect(saver.phase).toBe('nightCleared');
    expect(saver.wick).toBe(105);
    apply(saver, NEXT);
    expect([saver.night, saver.wick]).toEqual([2, 120]);

    const spender = newRun(14);
    apply(spender, NEXT);
    applyWhile(spender, (x) => legal(x).look, LOOK);
    for (let i = 0; i < 3; i++) {
      apply(spender, stamp(truthOf(spender)));
      apply(spender, NEXT);
    }
    expect(spender.wick).toBe(0);
    apply(spender, NEXT);
    expect([spender.night, spender.wick]).toEqual([2, 120]);
  });

  it('every night of a whole campaign opens with exactly its own budget (oracle play, 5 seeds)', () => {
    for (let seed = 1; seed <= 5; seed++) {
      const s = newRun(seed);
      const opened: [number, number][] = [[s.night, s.wick]];
      drive(s, (x) => (x.phase === 'case' && legal(x).look && x.current.looks < 7 ? LOOK : oracle(x)), (x) => {
        if (x.phase === 'nightIntro' && opened.at(-1)![0] !== x.night) opened.push([x.night, x.wick]);
      });
      expect(opened).toEqual(NIGHTS.map((n) => [n.night, n.budget]));
    }
  });
});

describe('rule 10: the tool is absent for the first case of Night 1 only', () => {
  it('Night 1 case 1 has no tool; every other case of every night offers it', () => {
    for (const n of NIGHTS) {
      for (let ci = 0; ci < n.cases.length; ci++) {
        const s = atCase(15, n.night, ci);
        const first = n.night === 1 && ci === 0;
        expect(s.current.toolAllowed).toBe(!first);
        expect(legal(s).tool).toBe(!first);
      }
    }
    const s = atCase(15, 1, 0);
    const before = snap(s);
    expect(apply(s, TOOL)).toEqual([]);
    expect(snap(s)).toBe(before);
  });
});

/* ============================================================== beyond the ten rules */

describe('illegal actions return [] and change nothing', () => {
  function expectNoop(s: RunState, a: Action): void {
    const before = snap(s);
    expect(apply(s, a)).toEqual([]);
    expect(snap(s)).toBe(before);
  }

  it('look with 0 wick', () => {
    const s = atCase(16, 2, 0);
    applyWhile(s, (x) => legal(x).look, LOOK);
    expectNoop(s, LOOK);
  });

  it('a second tool use', () => {
    const s = atCase(16, 2, 0);
    apply(s, TOOL);
    expectNoop(s, TOOL);
  });

  it('the tool on Night 1, case 1', () => {
    expectNoop(atCase(16, 1, 0), TOOL);
  });

  it('the tool with wick below its cost, for every device', () => {
    for (const d of DEVICE_IDS) {
      const loc = LOCATIONS.find((l) => l.device === d && !(l.night === 1 && l.caseIndex === 0))!;
      const s = atCase(16, loc.night, loc.caseIndex);
      applyWhile(s, (x) => x.wick >= DEVICES[d].tool.cost, LOOK);
      expectNoop(s, TOOL);
    }
  });

  it('a stamp outside a case: night intro, reveal, night cleared, night restart', () => {
    const s = newRun(16);
    expect(s.phase).toBe('nightIntro');
    expectNoop(s, stamp('fair'));
    expectNoop(s, LOOK);
    expectNoop(s, TOOL);
    apply(s, NEXT);
    apply(s, stamp('rigged'));
    expect(s.phase).toBe('reveal');
    expectNoop(s, stamp('fair'));
    expectNoop(s, stamp('rigged'));
    expectNoop(s, LOOK);
    expectNoop(s, TOOL);
    apply(s, NEXT);
    apply(s, stamp(truthOf(s)));
    apply(s, NEXT);
    apply(s, stamp(truthOf(s)));
    apply(s, NEXT);
    expect(s.phase).toBe('nightCleared');
    expectNoop(s, stamp('fair'));
    expectNoop(s, LOOK);

    const r = newRun(16, { night: 2, fingers: 1 });
    apply(r, NEXT);
    apply(r, stamp(wrongOf(r)));
    apply(r, NEXT);
    expect(r.phase).toBe('nightRestart');
    expectNoop(r, stamp('fair'));
    expectNoop(r, LOOK);
    expectNoop(r, TOOL);
  });

  it('"next" during a case', () => {
    const s = atCase(16, 5, 2);
    expectNoop(s, NEXT);
    apply(s, LOOK);
    expectNoop(s, NEXT);
  });

  it('a stamp with a verdict that is neither fair nor rigged, and an unknown action', () => {
    const s = atCase(16, 2, 0);
    expectNoop(s, { type: 'stamp', verdict: 'maybe' } as unknown as Action);
    expectNoop(s, { type: 'cheat' } as unknown as Action);
  });

  it('any action once the campaign is done', () => {
    const s = newRun(16, { night: NIGHT_COUNT });
    drive(s, oracle);
    expect(s.phase).toBe('done');
    expect(legal(s)).toEqual({ look: false, tool: false, stamp: false, next: false });
    for (const a of [LOOK, TOOL, NEXT, stamp('fair'), stamp('rigged')]) expectNoop(s, a);
  });
});

describe('phase flow', () => {
  const ALLOWED = new Set([
    'nightIntro>case',
    'case>case',
    'case>reveal',
    'reveal>case',
    'reveal>nightCleared',
    'reveal>nightRestart',
    'nightRestart>case',
    'nightCleared>nightIntro',
    'nightCleared>done',
  ]);

  it('nightIntro -> case -> reveal -> next case ... -> nightCleared -> next night\'s nightIntro, and done after Night 8', () => {
    const s = newRun(17);
    expect([s.night, s.phase, s.caseIndex, s.attempt]).toEqual([1, 'nightIntro', 0, 0]);
    for (const n of NIGHTS) {
      expect([s.night, s.phase, s.caseIndex, s.attempt, s.wick]).toEqual([n.night, 'nightIntro', 0, 0, n.budget]);
      expect(apply(s, NEXT)).toEqual([]);
      for (let ci = 0; ci < n.cases.length; ci++) {
        expect([s.phase, s.caseIndex]).toEqual(['case', ci]);
        expect([s.current.device, s.current.gaff]).toEqual([n.cases[ci]!.device, n.cases[ci]!.gaff]);
        apply(s, LOOK);
        apply(s, stamp(truthOf(s)));
        expect(s.phase).toBe('reveal');
        const ev = apply(s, NEXT);
        if (ci < n.cases.length - 1) expect(ev).toEqual([]);
        else expect(ev).toEqual([{ type: 'nightCleared', night: n.night, wickLeft: s.wick }]);
      }
      expect(s.phase).toBe('nightCleared');
      expect(s.wick).toBe(n.budget - n.cases.length);
      const ev = apply(s, NEXT);
      if (n.night < NIGHT_COUNT) expect(ev).toEqual([]);
      else expect(ev).toEqual([{ type: 'done' }]);
    }
    expect(s.phase).toBe('done');
    expect(s.night).toBe(NIGHT_COUNT);
    expect(s.log).toHaveLength(27);
    expect(marks(s)).toBe(27);
    expect(s.fingers).toBe(5);
  });

  it('newRun can start at any night; from Night 8 the campaign ends after its four cases', () => {
    for (const n of NIGHTS) {
      const s = newRun(18, { night: n.night });
      expect([s.night, s.phase, s.wick, s.fingers, s.caseIndex]).toEqual([n.night, 'nightIntro', n.budget, 5, 0]);
    }
    const s = newRun(18, { night: 8 });
    const t = drive(s, oracle);
    expect(t.actions.filter((a) => a.type === 'stamp')).toHaveLength(4);
    expect(allEvents(t).at(-1)).toEqual({ type: 'done' });
  });

  it('every transition seen over whole campaigns (with restarts) is one the flow allows (20 seeds)', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 20; seed++) {
      const s = newRun(seed + 100);
      const t = drive(s, sensible(8));
      t.phases.forEach((from, i) => {
        const to = (JSON.parse(t.states[i]!) as RunState).phase;
        seen.add(`${from}>${to}`);
      });
      expect(s.phase).toBe('done');
    }
    for (const x of seen) expect(ALLOWED.has(x), x).toBe(true);
    expect([...seen].sort()).toEqual([...ALLOWED].sort());
  });
});

describe('determinism', () => {
  it('the same seed and the same actions give identical events and states, over a whole campaign', () => {
    for (const seed of [1, 2024, 4_000_000_000]) {
      const a = drive(newRun(seed), sensible(15));
      const b = drive(newRun(seed), sensible(15));
      expect(b.actions).toEqual(a.actions);
      expect(b.events).toEqual(a.events);
      expect(b.states).toEqual(a.states);
      expect(JSON.parse(a.states.at(-1)!).phase).toBe('done');
    }
  });

  it('different seeds give different games', () => {
    const traces = [1, 2, 3, 4].map((seed) => JSON.stringify(drive(newRun(seed), sensible(15)).events));
    expect(new Set(traces).size).toBe(4);
    const truths = range(64).map((seed) => isRigged(atCase(seed, 1, 1)));
    expect(truths.some((x) => x) && truths.some((x) => !x)).toBe(true);
  });

  it('the seed is stored as an unsigned 32-bit integer', () => {
    expect(newRun(-1).seed).toBe(4294967295);
    expect(snap(newRun(-1))).toBe(snap(newRun(2 ** 32 - 1)));
    expect(drive(newRun(-1), sensible(5), undefined, 60).events).toEqual(drive(newRun(2 ** 32 - 1), sensible(5), undefined, 60).events);
  });
});

describe('cosmetic detail is consistent with the hit, and never changes an outcome', () => {
  it('through the reducer: every looked event shows a hit exactly when it hit, for every device (252,000 rounds)', () => {
    const seen = new Set<DeviceId>();
    for (const st of roundStats()) {
      expect(st.inconsistent, `${st.device}/${st.gaff}`).toBe(0);
      expect(st.cosmeticMismatch, `${st.device}/${st.gaff}`).toBe(0);
      seen.add(st.device);
    }
    expect([...seen].sort()).toEqual([...DEVICE_IDS].sort());
  });

  it('through the reducer: misses (and hits) are uniform over the faces, cards, pockets, balls, reels and shells that fit', () => {
    for (const d of DEVICE_IDS) {
      const rows = roundStats().filter((st) => st.device === d);
      for (const hit of [false, true]) {
        const counts = new Map<number, number>();
        for (const st of rows) for (const c of st.cosmetics) if (c.hit === hit) counts.set(c.x, (counts.get(c.x) ?? 0) + 1);
        expectUniform(counts, allowed(d, hit), `${d} ${hit ? 'hits' : 'misses'} (run)`);
      }
    }
    // The brief's particular cases, spelled out.
    expect(allowed('die', false)).toEqual([1, 2, 3, 4, 5]);
    expect(allowed('die', true)).toEqual([6]);
    expect(allowed('cards', true)).toHaveLength(16);
    expect(allowed('cards', false)).toHaveLength(36);
    expect(allowed('wheel', true)).toEqual([0, 1, 2]);
    expect(allowed('drum', true)).toEqual([0, 1, 2, 3, 4]);
    expect(allowed('slots', true)).toEqual([0, 43, 86, 129, 172, 215]);
    expect(allowed('slots', false)).toHaveLength(210);
    expect(allowed('shell', true)).toEqual([0, 4, 8]);
  });

  it('cosmeticFor directly, with a seeded makeRng: consistent and uniform (2,000 draws per value, every device, hit and miss)', () => {
    for (const d of DEVICE_IDS) {
      for (const hit of [false, true]) {
        const cats = allowed(d, hit);
        const rng = makeRng(31337 + DEVICE_IDS.indexOf(d) * 2 + (hit ? 1 : 0));
        const counts = new Map<number, number>();
        for (let i = 0; i < 2000 * cats.length; i++) {
          const x = cosmeticFor(d, hit, rng);
          counts.set(x, (counts.get(x) ?? 0) + 1);
        }
        expectUniform(counts, cats, `${d} ${hit ? 'hits' : 'misses'} (cosmeticFor)`);
      }
    }
  });

  it('extra cosmetic, jar and truth reads between actions change nothing (two whole campaigns)', () => {
    for (const seed of [41, 42]) {
      const plain = drive(newRun(seed), sensible(12));
      const busy = drive(newRun(seed), sensible(12), (s) => {
        for (let i = 0; i < 12; i++) {
          cosmeticAt(s, i, true);
          cosmeticAt(s, i + 100, false);
        }
        jarRounds(s, 50);
        longRun(s, 50);
        isRigged(s);
        trueRate(s);
        cloneRun(s);
        legal(s);
      });
      expect(busy.events).toEqual(plain.events);
      expect(busy.states).toEqual(plain.states);
    }
  });
});

describe('the reveal jar: longRun and jarRounds', () => {
  it('is deterministic, the right length, made of 0s and 1s, and longRun is its sum', () => {
    const s = atCase(19, 2, 0);
    const a = jarRounds(s);
    expect(a).toHaveLength(10_000);
    expect(jarRounds(s, 250)).toHaveLength(250);
    expect(Array.from(jarRounds(s, 250))).toEqual(Array.from(a.slice(0, 250)));
    expect(Array.from(jarRounds(cloneRun(s)))).toEqual(Array.from(a));
    expect(Array.from(jarRounds(JSON.parse(snap(s)) as RunState))).toEqual(Array.from(a));
    expect(a.every((x) => x === 0 || x === 1)).toBe(true);
    const sum = a.reduce((t, x) => t + x, 0);
    expect(longRun(s)).toBe(sum);
    expect(longRun(s, 10_000)).toBe(sum);
    expect(longRun(s, 250)).toBe(jarRounds(s, 250).reduce((t, x) => t + x, 0));
    expect(longRun(s, 0)).toBe(0);
    // Watching does not move the jar: it is the table's own long run.
    for (let i = 0; i < 30; i++) apply(s, LOOK);
    expect(longRun(s)).toBe(sum);
  });

  it(`runs at the table's true rate: within ${Z} SE over 10,000 rounds, every gaff, fair and rigged`, () => {
    for (const loc of LOCATIONS) {
      const found = new Set<boolean>();
      for (let seed = 1; found.size < 2 && seed < 200; seed++) {
        const s = atCase(seed, loc.night, loc.caseIndex);
        const rigged = isRigged(s);
        if (found.has(rigged)) continue;
        found.add(rigged);
        const rate = hitRate(loc.device, loc.gaff, rigged);
        expect(trueRate(s)).toBe(rate);
        const k = longRun(s, 10_000);
        expect(within(k, 10_000, rate), `${loc.device}/${loc.gaff} ${rigged ? 'rigged' : 'fair'}: ${k} in 10,000, rate ${rate}`).toBe(true);
      }
      expect(found.size).toBe(2);
    }
  });
});

describe('save, reload and continue', () => {
  const spec = (seed: number) => ({ game: 'house-edge', version: 1, defaults: () => newRun(seed), validate: isRunState });

  /** The first seed whose campaign under sensible(10) includes a night restart, so reloads cover one too. */
  let restartSeed = 0;
  function seedWithRestart(): number {
    for (let seed = 1; !restartSeed && seed < 60; seed++) {
      const t = drive(newRun(seed), sensible(10));
      if (allEvents(t).some((e) => e.type === 'nightRestart')) restartSeed = seed;
    }
    expect(restartSeed, 'no seed in 1..59 has a night restart under sensible(10)').toBeGreaterThan(0);
    return restartSeed;
  }

  async function replayWithReloads(seed: number, reloadAt: (i: number, s: RunState) => boolean): Promise<{ trace: Trace; reloads: number }> {
    const policy = sensible(10);
    const store = createSave<RunState>(memoryKV(), spec(seed));
    let s = newRun(seed);
    await store.save(s);
    let reloads = 0;
    const trace: Trace = { actions: [], events: [], states: [], phases: [] };
    while (s.phase !== 'done' && trace.actions.length < 5_000) {
      if (reloadAt(trace.actions.length, s)) {
        const { data, source } = await store.load();
        expect(source).toBe('main');
        expect(snap(data)).toBe(snap(s));
        s = JSON.parse(JSON.stringify(data)) as RunState; // a fresh object: nothing shared with the live state
        reloads++;
      }
      const a = policy(s);
      trace.phases.push(s.phase);
      trace.actions.push(a);
      trace.events.push(apply(s, a));
      trace.states.push(snap(s));
      await store.save(s);
    }
    return { trace, reloads };
  }

  it('reloading at chosen points (mid-case after looks, before a stamp, in a reveal, at a restart, between nights) gives the same events as an uninterrupted run', async () => {
    const seed = seedWithRestart();
    const straight = drive(newRun(seed), sensible(10));
    expect(allEvents(straight).some((e) => e.type === 'nightRestart')).toBe(true);
    expect(JSON.parse(straight.states.at(-1)!).phase).toBe('done');
    const { trace, reloads } = await replayWithReloads(
      seed,
      (i, s) => i === 0 || (s.phase === 'case' && [1, 4, 9, 10].includes(s.current.looks)) || (s.phase !== 'case' && i % 3 === 0) || i % 41 === 0,
    );
    expect(reloads).toBeGreaterThan(30);
    expect(trace.actions).toEqual(straight.actions);
    expect(trace.events).toEqual(straight.events);
    expect(trace.states).toEqual(straight.states);
  });

  it('reloading before every single action gives the same events as an uninterrupted run', async () => {
    const seed = seedWithRestart();
    const straight = drive(newRun(seed), sensible(10));
    const { trace, reloads } = await replayWithReloads(seed, () => true);
    expect(reloads).toBe(straight.actions.length);
    expect(trace.events).toEqual(straight.events);
    expect(trace.states).toEqual(straight.states);
  });

  it('a reload never re-rolls: quitting and reloading before a look, a tool reading or a stamp gives what was (or would have been) seen', async () => {
    const store = createSave<RunState>(memoryKV(), spec(23));
    for (let seed = 23; seed < 43; seed++) {
      const live = atCase(seed, 3, 1);
      for (let i = 0; i < 6; i++) apply(live, LOOK);
      await store.save(live);
      const look = apply(live, LOOK);
      const tool = apply(live, TOOL);
      const st = apply(live, stamp('rigged'));
      for (let attempt = 0; attempt < 3; attempt++) {
        const { data } = await store.load();
        const again = JSON.parse(JSON.stringify(data)) as RunState;
        expect(apply(again, LOOK)).toEqual(look);
        expect(apply(again, TOOL)).toEqual(tool);
        expect(apply(again, stamp('rigged'))).toEqual(st);
      }
    }
  });

  it('isRunState accepts a run and rejects what is not one, so a bad save falls back instead of loading', async () => {
    expect(isRunState(newRun(1))).toBe(true);
    expect(isRunState(JSON.parse(snap(newRun(1, { night: 8 }))))).toBe(true);
    expect(isRunState(null)).toBe(false);
    expect(isRunState({})).toBe(false);
    expect(isRunState('run')).toBe(false);
    expect(isRunState({ ...newRun(1), night: 9 })).toBe(false);
    expect(isRunState({ ...newRun(1), night: 0 })).toBe(false);
    expect(isRunState({ ...newRun(1), log: null })).toBe(false);
    const kv = memoryKV();
    const store = createSave<RunState>(kv, spec(99));
    await createSave<unknown>(kv, { game: 'house-edge', version: 1, defaults: () => null }).save({ not: 'a run' });
    const { data, source } = await store.load();
    expect(source).toBe('defaults');
    expect(snap(data)).toBe(snap(newRun(99)));
  });
});
