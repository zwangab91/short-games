/* What the player owns and has done: currency, levels, bests, flags, per stage. Pure and
   unit-tested. Saved with the kit's createSave (version 3: one record per stage). The water itself
   is never saved. Each stage keeps its own spray: the spec resets sizes on a new stage, and a pond's
   leftover spray would buy half the lake. */
import { flagWet, sprayFor, startOwned, type Economy, type Family, type Owned, type RunResult } from './economy';
import { STAGES, type StageDef, type StageKey } from './stages';
import { validDrawn, type Drawn } from './drawn';

export interface Progress {
  stage: StageKey;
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
  /** Walls the player drew, per family; a family not listed stands as its helper. */
  drawn: Drawn;
}

/** The whole save: the stage being played and a record per stage reached. */
export interface SaveData {
  current: StageKey;
  stages: Partial<Record<StageKey, Progress>>;
}

export const SAVE_VERSION = 4;

export function newProgress(stage: StageDef): Progress {
  return { stage: stage.id, spray: 0, owned: startOwned(stage), best: null, flags: Array(stage.flags.length).fill(false), runs: 0, finished: false, aim: null, earned: 0, drawn: {} };
}

export function newSave(): SaveData {
  return { current: 'pond', stages: { pond: newProgress(STAGES.pond) } };
}

/**
 * One version at a time (the kit chains them). Version 1 held the pond's record alone, without the
 * Reflector family; version 2 had no Funnel family; version 3 had no drawn walls (every wall family
 * stood as its helper, which is what an empty `drawn` means).
 */
export function migrateSave(data: unknown, from: number): unknown {
  if (from === 1) {
    const p = data as Progress & { owned: Omit<Owned, 'reflector' | 'funnel'> };
    return { current: 'pond', stages: { pond: { ...p, stage: 'pond', owned: { ...p.owned, reflector: 0 } } } };
  }
  if (from === 2) {
    const s = data as { current: StageKey; stages: Record<string, Progress & { owned: Omit<Owned, 'funnel'> }> };
    const stages: Partial<Record<StageKey, Progress>> = {};
    for (const [k, p] of Object.entries(s.stages)) stages[k as StageKey] = { ...p, owned: { ...p.owned, funnel: 0 } } as Progress;
    return { current: s.current, stages };
  }
  if (from === 3) {
    const s = data as { current: StageKey; stages: Record<string, Omit<Progress, 'drawn'>> };
    const stages: Partial<Record<StageKey, Progress>> = {};
    for (const [k, p] of Object.entries(s.stages)) stages[k as StageKey] = { ...p, drawn: {} };
    return { current: s.current, stages } satisfies SaveData;
  }
  return data;
}

export function validateProgress(d: unknown): d is Progress {
  const p = d as Progress;
  return (
    !!p &&
    p.stage in STAGES &&
    Number.isFinite(p.spray) &&
    p.spray >= 0 &&
    !!p.owned &&
    [p.owned.mass, p.owned.impact, p.owned.aim, p.owned.reflector, p.owned.funnel].every((n) => Number.isInteger(n) && n >= 0) &&
    (p.best === null || Number.isFinite(p.best)) &&
    Array.isArray(p.flags) &&
    p.flags.length === STAGES[p.stage].flags.length &&
    Number.isInteger(p.runs) &&
    typeof p.finished === 'boolean' &&
    validDrawn(STAGES[p.stage], p.drawn)
  );
}

export function validateSave(d: unknown): d is SaveData {
  const s = d as SaveData;
  if (!s || !(s.current in STAGES) || !s.stages || !s.stages.pond) return false;
  for (const [k, p] of Object.entries(s.stages)) if (!(k in STAGES) || !validateProgress(p) || p.stage !== k) return false;
  return isUnlocked(s, s.current);
}

/** The pond is always open; each later stage opens when the one before it is finished. */
export function isUnlocked(s: SaveData, k: StageKey): boolean {
  const order = Object.keys(STAGES) as StageKey[];
  const i = order.indexOf(k);
  return i === 0 || s.stages[order[i - 1]!]?.finished === true;
}

/** The stage after this one, if there is one. */
export function nextStage(k: StageKey): StageKey | null {
  const order = Object.keys(STAGES) as StageKey[];
  return order[order.indexOf(k) + 1] ?? null;
}

/** Move to a stage (if it is open), creating its record the first time. Returns false if it is locked. */
export function enterStage(s: SaveData, k: StageKey): boolean {
  if (!isUnlocked(s, k)) return false;
  s.stages[k] ??= newProgress(STAGES[k]);
  s.current = k;
  return true;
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
