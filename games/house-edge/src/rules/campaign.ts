/* The eight nights and their wick budgets (docs/games/01-house-edge.md section 4, "The eight
   nights"). Budgets are 1.25 times what the careful simulated player uses, rounded up to 5, as
   computed by spikes/house-edge-balance/balance.py. test/tables.test.ts checks every number here
   against balance.json. */
import { rate, type DeviceId, type Rate } from './props';

export interface CaseSpec {
  device: DeviceId;
  gaff: string;
  /** Chance that the case is rigged. 1 in 2 when there is no tip slip. */
  prior: Rate;
  /** False only for the first case of Night 1 (rule 10). */
  toolAllowed: boolean;
  /** True when a tip slip states the prior. Without one, the House's standing word is 1 in 2. */
  tip: boolean;
}

export interface NightSpec {
  /** 1-based, as players count them. */
  night: number;
  /** Key prefix for this night's strings: `night.<id>.title`, `.teaches`. */
  id: string;
  budget: number;
  cases: CaseSpec[];
}

const half = rate(1, 2);
const c = (device: DeviceId, gaff: string, prior: Rate = half, toolAllowed = true): CaseSpec => ({
  device,
  gaff,
  prior,
  toolAllowed,
  tip: prior.num * 2 !== prior.den,
});

export const NIGHTS: NightSpec[] = [
  { night: 1, id: 'coin', budget: 105, cases: [c('coin', 'heavy', half, false), c('coin', 'heavy'), c('coin', 'heavy')] },
  { night: 2, id: 'die', budget: 120, cases: [c('die', 'loaded'), c('die', 'loaded'), c('coin', 'shaved')] },
  { night: 3, id: 'drum', budget: 100, cases: [c('drum', 'short'), c('cards', 'stacked'), c('die', 'loaded')] },
  { night: 4, id: 'wheel', budget: 120, cases: [c('wheel', 'magnet'), c('wheel', 'magnet'), c('cards', 'stacked')] },
  {
    night: 5,
    id: 'informant',
    budget: 155,
    cases: [c('coin', 'shaved', rate(3, 4)), c('wheel', 'tilt', rate(1, 4)), c('die', 'tapped', rate(3, 4)), c('drum', 'light', rate(1, 4))],
  },
  { night: 6, id: 'slots', budget: 145, cases: [c('slots', 'starved'), c('shell', 'palmed'), c('slots', 'tight')] },
  {
    night: 7,
    id: 'quiet',
    budget: 150,
    cases: [c('cards', 'salted', rate(1, 5)), c('die', 'tapped', rate(1, 5)), c('wheel', 'tilt', rate(1, 5)), c('shell', 'slow', rate(1, 5))],
  },
  { night: 8, id: 'last', budget: 230, cases: [c('coin', 'shaved'), c('slots', 'tight'), c('cards', 'salted'), c('wheel', 'tilt')] },
];

export const NIGHT_COUNT = NIGHTS.length;

/** The night with this 1-based number. */
export function nightSpec(night: number): NightSpec {
  const n = NIGHTS[night - 1];
  if (!n) throw new Error(`no night ${night}`);
  return n;
}

export function caseSpec(night: number, caseIndex: number): CaseSpec {
  const k = nightSpec(night).cases[caseIndex];
  if (!k) throw new Error(`no case ${caseIndex} on night ${night}`);
  return k;
}

export const TOTAL_CASES = NIGHTS.reduce((s, n) => s + n.cases.length, 0);
export const TOTAL_WICK = NIGHTS.reduce((s, n) => s + n.budget, 0);
