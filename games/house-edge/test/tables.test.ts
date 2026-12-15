/* The tables in src/rules/props.ts and src/rules/campaign.ts must equal what the balance script
   produced (spikes/house-edge-balance/balance.json) and the exact fractions written in
   docs/games/01-house-edge.md, section 4. This file exists to fail when code and script drift
   (CLAUDE.md, rule 4): to change a number, change balance.py, rerun it, then change the code. */
import { describe, expect, it } from 'vitest';
import balance from '../../../spikes/house-edge-balance/balance.json';
import { NIGHT_COUNT, NIGHTS, TOTAL_CASES, TOTAL_WICK } from '../src/rules/campaign';
import {
  DEVICE_IDS,
  DEVICES,
  gaffOf,
  hitRate,
  p,
  RESTART_FINGERS,
  START_FINGERS,
  toolRate,
  WATCH_COST,
  type DeviceId,
  type Rate,
} from '../src/rules/props';

const TOL = 1e-12;

interface PropRow {
  prop: string;
  gaff: string;
  p0: number;
  p1: number;
  tool: string;
  tool_cost: number;
  tool_catches: number;
  tool_cries_wolf: number;
}
const PROPS = balance.props as PropRow[];
/** [device, gaff, prior] or [device, gaff, prior, 'notool']. */
const CASES = balance.campaign.cases as (string | number)[][][];
const BUDGETS = balance.campaign.budgets as number[];
const CAREFUL_USE = balance.campaign.careful_use as number[];

/** The script names tools in words; the code keys them by a short id. */
const TOOL_ID_OF_SCRIPT_NAME: Record<string, string> = {
  scale: 'scale',
  'float test': 'float',
  'UV lamp': 'uv',
  'spirit level': 'level',
  'peek in the drum': 'peek',
  'open the back': 'back',
  mirror: 'mirror',
};

const r = (num: number, den: number): Rate => ({ num, den });

/* Section 4 of the spec, written out by hand from the prose tables. */
const SPEC_DEVICES: Record<
  DeviceId,
  { posted: Rate; houseLikesHit: boolean; blatant: [string, Rate]; subtle: [string, Rate]; tool: [string, number, Rate, Rate] }
> = {
  coin: { posted: r(1, 2), houseLikesHit: true, blatant: ['heavy', r(70, 100)], subtle: ['shaved', r(63, 100)], tool: ['scale', 6, r(16, 20), r(2, 20)] },
  die: { posted: r(1, 6), houseLikesHit: true, blatant: ['loaded', r(1, 3)], subtle: ['tapped', r(28, 100)], tool: ['float', 6, r(17, 20), r(3, 20)] },
  cards: { posted: r(16, 52), houseLikesHit: true, blatant: ['stacked', r(26, 52)], subtle: ['salted', r(22, 52)], tool: ['uv', 7, r(14, 20), r(1, 20)] },
  wheel: { posted: r(3, 12), houseLikesHit: true, blatant: ['magnet', r(42, 100)], subtle: ['tilt', r(36, 100)], tool: ['level', 6, r(15, 20), r(3, 20)] },
  drum: { posted: r(5, 20), houseLikesHit: false, blatant: ['short', r(10, 100)], subtle: ['light', r(14, 100)], tool: ['peek', 8, r(17, 20), r(2, 20)] },
  slots: { posted: r(1, 5), houseLikesHit: false, blatant: ['starved', r(8, 100)], subtle: ['tight', r(12, 100)], tool: ['back', 8, r(16, 20), r(2, 20)] },
  shell: { posted: r(1, 3), houseLikesHit: false, blatant: ['palmed', r(1, 6)], subtle: ['slow', r(22, 100)], tool: ['mirror', 5, r(13, 20), r(3, 20)] },
};

const half = r(1, 2);
/* The eight nights as the spec's table states them: [device, gaff, prior]. */
const SPEC_NIGHTS: { budget: number; cases: [DeviceId, string, Rate][] }[] = [
  { budget: 105, cases: [['coin', 'heavy', half], ['coin', 'heavy', half], ['coin', 'heavy', half]] },
  { budget: 120, cases: [['die', 'loaded', half], ['die', 'loaded', half], ['coin', 'shaved', half]] },
  { budget: 100, cases: [['drum', 'short', half], ['cards', 'stacked', half], ['die', 'loaded', half]] },
  { budget: 120, cases: [['wheel', 'magnet', half], ['wheel', 'magnet', half], ['cards', 'stacked', half]] },
  { budget: 155, cases: [['coin', 'shaved', r(3, 4)], ['wheel', 'tilt', r(1, 4)], ['die', 'tapped', r(3, 4)], ['drum', 'light', r(1, 4)]] },
  { budget: 145, cases: [['slots', 'starved', half], ['shell', 'palmed', half], ['slots', 'tight', half]] },
  { budget: 150, cases: [['cards', 'salted', r(1, 5)], ['die', 'tapped', r(1, 5)], ['wheel', 'tilt', r(1, 5)], ['shell', 'slow', r(1, 5)]] },
  { budget: 230, cases: [['coin', 'shaved', half], ['slots', 'tight', half], ['cards', 'salted', half], ['wheel', 'tilt', half]] },
];

function expectProperFraction(x: Rate): void {
  expect(Number.isInteger(x.num)).toBe(true);
  expect(Number.isInteger(x.den)).toBe(true);
  expect(x.num).toBeGreaterThan(0);
  expect(x.den).toBeGreaterThan(x.num);
}

describe('props.ts equals balance.json', () => {
  it('has exactly the 14 device/gaff pairs of the script, no more and no fewer', () => {
    const inCode = DEVICE_IDS.flatMap((d) => DEVICES[d].gaffs.map((g) => `${d}/${g.id}`)).sort();
    const inScript = PROPS.map((row) => `${row.prop}/${row.gaff}`).sort();
    expect(inCode).toEqual(inScript);
    expect(inCode).toHaveLength(14);
    expect(DEVICE_IDS.slice().sort()).toEqual(['cards', 'coin', 'die', 'drum', 'shell', 'slots', 'wheel']);
  });

  for (const row of PROPS) {
    it(`${row.prop}/${row.gaff}: posted rate, gaff rate and tool match the script`, () => {
      const device = DEVICES[row.prop as DeviceId];
      expect(device).toBeDefined();
      expect(device.id).toBe(row.prop);
      // Posted (fair) rate against p0, the gaff's rate against p1, to 1e-12.
      expect(Math.abs(p(device.posted) - row.p0)).toBeLessThan(TOL);
      expect(Math.abs(p(gaffOf(row.prop as DeviceId, row.gaff).rate) - row.p1)).toBeLessThan(TOL);
      // The helpers the reducer samples from agree too.
      expect(Math.abs(hitRate(row.prop as DeviceId, row.gaff, false) - row.p0)).toBeLessThan(TOL);
      expect(Math.abs(hitRate(row.prop as DeviceId, row.gaff, true) - row.p1)).toBeLessThan(TOL);
      // Tool: which one, its cost, how often it catches a rigged table and cries wolf on a fair one.
      expect(device.tool.id).toBe(TOOL_ID_OF_SCRIPT_NAME[row.tool]);
      expect(device.tool.cost).toBe(row.tool_cost);
      expect(Math.abs(p(device.tool.catches) - row.tool_catches)).toBeLessThan(TOL);
      expect(Math.abs(p(device.tool.criesWolf) - row.tool_cries_wolf)).toBeLessThan(TOL);
      expect(Math.abs(toolRate(row.prop as DeviceId, true) - row.tool_catches)).toBeLessThan(TOL);
      expect(Math.abs(toolRate(row.prop as DeviceId, false) - row.tool_cries_wolf)).toBeLessThan(TOL);
    });
  }

  it('each device has one tool, the same in every script row for that device', () => {
    for (const d of DEVICE_IDS) {
      const rows = PROPS.filter((row) => row.prop === d);
      expect(rows).toHaveLength(2);
      for (const row of rows) expect(TOOL_ID_OF_SCRIPT_NAME[row.tool]).toBe(DEVICES[d].tool.id);
    }
  });

  it('houseLikesHit is true exactly when a rigged table hits more often than posted', () => {
    for (const d of DEVICE_IDS) {
      for (const row of PROPS.filter((x) => x.prop === d)) {
        expect(DEVICES[d].houseLikesHit).toBe(row.p1 > row.p0);
      }
    }
  });
});

describe('props.ts states the exact fractions written in spec section 4', () => {
  for (const d of DEVICE_IDS) {
    it(`${d}: posted, gaffs and tool are exactly as written`, () => {
      const want = SPEC_DEVICES[d];
      const dev = DEVICES[d];
      // Exact numerator and denominator, not just the value: the placard prints them as written.
      expect(dev.posted).toEqual(want.posted);
      expect(dev.houseLikesHit).toBe(want.houseLikesHit);
      expect(dev.gaffs[0]).toEqual({ id: want.blatant[0], rate: want.blatant[1], subtle: false });
      expect(dev.gaffs[1]).toEqual({ id: want.subtle[0], rate: want.subtle[1], subtle: true });
      expect(dev.tool).toEqual({ id: want.tool[0], cost: want.tool[1], catches: want.tool[2], criesWolf: want.tool[3] });
      for (const x of [dev.posted, dev.gaffs[0].rate, dev.gaffs[1].rate, dev.tool.catches, dev.tool.criesWolf]) expectProperFraction(x);
    });
  }

  it('spot checks from the brief: die posted 1 in 6, cards stacked 26 of 52', () => {
    expect(DEVICES.die.posted).toEqual({ num: 1, den: 6 });
    expect(gaffOf('cards', 'stacked').rate).toEqual({ num: 26, den: 52 });
    expect(DEVICES.cards.posted).toEqual({ num: 16, den: 52 });
    expect(gaffOf('shell', 'palmed').rate).toEqual({ num: 1, den: 6 });
  });

  it('gaffOf rejects a gaff the device does not have', () => {
    expect(() => gaffOf('coin', 'loaded')).toThrow();
  });
});

describe('campaign.ts equals balance.json', () => {
  it('has eight nights, as the script does', () => {
    expect(NIGHT_COUNT).toBe(8);
    expect(NIGHTS).toHaveLength(CASES.length);
    expect(BUDGETS).toHaveLength(8);
    NIGHTS.forEach((n, i) => expect(n.night).toBe(i + 1));
  });

  for (let ni = 0; ni < CASES.length; ni++) {
    it(`Night ${ni + 1}: case list, priors, tool flags and budget match the script`, () => {
      const night = NIGHTS[ni]!;
      const script = CASES[ni]!;
      expect(night.budget).toBe(BUDGETS[ni]);
      expect(night.cases).toHaveLength(script.length);
      script.forEach((row, ci) => {
        const k = night.cases[ci]!;
        const [device, gaff, prior, flag] = row as [string, string, number, string | undefined];
        expect(k.device).toBe(device);
        expect(k.gaff).toBe(gaff);
        expect(Math.abs(p(k.prior) - prior)).toBeLessThan(TOL);
        // The script marks only Night 1, case 1 as "notool" (rule 10).
        expect(flag === 'notool').toBe(!k.toolAllowed);
        expect(row.length === 4).toBe(flag === 'notool');
        // The gaff belongs to the device.
        expect(() => gaffOf(k.device, k.gaff)).not.toThrow();
      });
    });
  }

  it('"notool" appears on Night 1, case 1 and nowhere else', () => {
    const marked: string[] = [];
    CASES.forEach((night, ni) => night.forEach((row, ci) => row[3] === 'notool' && marked.push(`${ni + 1}/${ci + 1}`)));
    expect(marked).toEqual(['1/1']);
    const off: string[] = [];
    NIGHTS.forEach((n) => n.cases.forEach((k, ci) => !k.toolAllowed && off.push(`${n.night}/${ci + 1}`)));
    expect(off).toEqual(['1/1']);
  });

  it('budgets are 1.25 times the careful player\'s use, rounded up to 5 (the script\'s rule)', () => {
    expect(CAREFUL_USE).toHaveLength(8);
    CAREFUL_USE.forEach((u, i) => expect(Math.ceil((1.25 * u) / 5) * 5).toBe(BUDGETS[i]));
  });
});

describe('campaign.ts states the nights as written in spec section 4', () => {
  it('every case, prior (as an exact fraction) and budget', () => {
    expect(NIGHTS.map((n) => n.budget)).toEqual(SPEC_NIGHTS.map((n) => n.budget));
    NIGHTS.forEach((n, ni) => {
      expect(n.cases.map((k) => [k.device, k.gaff, k.prior])).toEqual(SPEC_NIGHTS[ni]!.cases);
      for (const k of n.cases) expectProperFraction(k.prior);
    });
  });

  it('a tip slip is shown exactly when the prior is not the House\'s standing 1 in 2 (Nights 5 and 7)', () => {
    NIGHTS.forEach((n) =>
      n.cases.forEach((k) => {
        expect(k.tip).toBe(p(k.prior) !== 0.5);
        expect(k.tip).toBe(n.night === 5 || n.night === 7);
      }),
    );
  });

  it('27 cases and 1,125 wick in all', () => {
    expect(TOTAL_CASES).toBe(27);
    expect(TOTAL_WICK).toBe(1125);
    expect(CASES.reduce((s, n) => s + n.length, 0)).toBe(27);
    expect(BUDGETS.reduce((s, b) => s + b, 0)).toBe(1125);
  });
});

describe('rules constants equal balance.json "rules"', () => {
  it('watch cost, starting fingers, restart fingers', () => {
    expect(WATCH_COST).toBe(balance.rules.watch_cost);
    expect(START_FINGERS).toBe(balance.rules.fingers);
    expect(RESTART_FINGERS).toBe(balance.rules.restart_fingers);
    // and as written in spec section 3
    expect([WATCH_COST, START_FINGERS, RESTART_FINGERS]).toEqual([1, 5, 2]);
  });
});
