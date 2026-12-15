/* What the player owns and has done: currency, levels, bests, flags. Pure and unit-tested.
   Saved with the kit's createSave (version 1). The water itself is never saved. */
import { flagWet, sprayFor, type Economy, type Family, type Owned, type RunResult } from './economy';

export interface Progress {
  stage: 'pond';
  spray: number;
  owned: Owned;
  /** Best run-up so far, m above the still level; null before the first run. */
  best: number | null;
  /** Flags wetted at least once, in the stage's order; the last is the finish post. */
  flags: boolean[];
  runs: number;
  finished: boolean;
  /** Where the player last aimed, in cells; null until Aim is used. */
  aim: [number, number] | null;
  /** Everything ever earned. */
  earned: number;
}

export const SAVE_VERSION = 1;

export function newProgress(flagCount: number): Progress {
  return { stage: 'pond', spray: 0, owned: { mass: 0, impact: 0, aim: 0 }, best: null, flags: Array(flagCount).fill(false), runs: 0, finished: false, aim: null, earned: 0 };
}

export function validateProgress(d: unknown): d is Progress {
  const p = d as Progress;
  return (
    !!p &&
    p.stage === 'pond' &&
    Number.isFinite(p.spray) &&
    p.spray >= 0 &&
    !!p.owned &&
    [p.owned.mass, p.owned.impact, p.owned.aim].every((n) => Number.isInteger(n) && n >= 0) &&
    (p.best === null || Number.isFinite(p.best)) &&
    Array.isArray(p.flags) &&
    Number.isInteger(p.runs) &&
    typeof p.finished === 'boolean'
  );
}

/** Cost of the next level of a family, or null when the family is maxed out. */
export function nextCost(e: Economy, p: Progress, f: Family): number | null {
  const c = e.costs[f][p.owned[f]];
  return c === undefined ? null : c;
}

export function canBuy(e: Economy, p: Progress, f: Family): boolean {
  const c = nextCost(e, p, f);
  return c !== null && p.spray >= c;
}

/** Buy the next level. Returns false (and changes nothing) if it is maxed out or unaffordable. */
export function buy(e: Economy, p: Progress, f: Family): boolean {
  const c = nextCost(e, p, f);
  if (c === null || p.spray < c) return false;
  p.spray -= c;
  p.owned = { ...p.owned, [f]: p.owned[f] + 1 };
  return true;
}

export interface Scored {
  runUp: number;
  /** Spray for the run-up. */
  runSpray: number;
  /** Bonuses for flags wetted for the first time. */
  flagSpray: number;
  earned: number;
  newFlags: number[];
  newBest: boolean;
  previousBest: number | null;
  /** True on the run that first wetted the finish post. */
  finishedNow: boolean;
}

/** Score a finished run: pay for the run-up and for flags wetted for the first time. */
export function score(e: Economy, flagHeights: number[], p: Progress, r: RunResult): Scored {
  const runSpray = sprayFor(e, r.runUp);
  const newFlags: number[] = [];
  let flagSpray = 0;
  r.flags.forEach((reading, k) => {
    if (k < p.flags.length && !p.flags[k] && flagWet(e, flagHeights[k]!, reading)) {
      p.flags = p.flags.map((v, i) => (i === k ? true : v));
      newFlags.push(k);
      flagSpray += e.flagBonus[k] ?? 0;
    }
  });
  const previousBest = p.best;
  const newBest = r.runUp > 0 && (p.best === null || r.runUp > p.best + 1e-9);
  if (newBest) p.best = r.runUp;
  const earned = runSpray + flagSpray;
  p.spray += earned;
  p.earned += earned;
  p.runs += 1;
  const finishedNow = !p.finished && p.flags[p.flags.length - 1] === true;
  if (finishedNow) p.finished = true;
  return { runUp: r.runUp, runSpray, flagSpray, earned, newFlags, newBest, previousBest, finishedNow };
}
