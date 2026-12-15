/* The pond's economy, computed from the solver's numbers (docs/games/02-big-wave.md section 6).

   Pure: spikes/water-big-wave/economy.mjs calls designEconomy() on the physics table the sweep
   wrote and saves the result as content/tuning/<stage>.json, which the game reads. A unit test
   recomputes it and fails if the two disagree, so no number here is ever typed by hand. */

export type Family = 'mass' | 'impact' | 'aim';
export const FAMILIES: Family[] = ['mass', 'impact', 'aim'];

/** One solver run as the sweep recorded it. */
export interface RunResult {
  /** Highest wet bed on the target shore above the still level, m. */
  runUp: number;
  /** Per flag: highest wet bed in its region above the still level, m, or null if it stayed dry. */
  flags: (number | null)[];
  peakDepth?: number;
}

export interface Physics {
  stage: string;
  hash: number;
  dt: number;
  runSteps: number;
  flagHeights: number[];
  fixedDrop: [number, number];
  candidates: [number, number][];
  /** fixed[mass][impact] */
  fixed: RunResult[][];
  /** aimed[mass][impact][candidate] */
  aimed: RunResult[][][];
}

export interface Economy {
  /** spray = round(scale * (runUp / unit) ^ power) for a run, plus flag bonuses the first time. */
  reward: { unit: number; power: number; scale: number };
  /** Bonus the first time each flag is wetted (the last is the finish post). */
  flagBonus: number[];
  /** Cost of each purchasable level, in order: costs.mass[0] buys Mass level 1. */
  costs: Record<Family, number[]>;
  /** Flags compare with this margin, m: half the beach's height step per cell. */
  margin: number;
}

export interface Owned {
  mass: number;
  impact: number;
  aim: number;
}

export function sprayFor(e: Economy, runUp: number): number {
  if (!(runUp > 0)) return 0;
  return Math.round(e.reward.scale * Math.pow(runUp / e.reward.unit, e.reward.power));
}

export function flagWet(e: Economy, flagHeight: number, reading: number | null): boolean {
  return reading !== null && reading >= flagHeight - e.margin;
}

/** The result a player with these levels gets at a drop point: the fixed point without Aim, else the best candidate (the designer's reference placement). */
export function referenceRun(p: Physics, owned: Owned, e?: Economy): { run: RunResult; at: [number, number] } {
  const fixed = p.fixed[owned.mass]![owned.impact]!;
  if (owned.aim < 1) return { run: fixed, at: p.fixedDrop };
  const runs = p.aimed[owned.mass]![owned.impact]!;
  let best = 0;
  const value = (r: RunResult) => (e ? sprayFor(e, r.runUp) + r.flags.filter((f, k) => flagWet(e, p.flagHeights[k]!, f)).length * 1e6 : r.runUp);
  for (let i = 1; i < runs.length; i++) if (value(runs[i]!) > value(runs[best]!)) best = i;
  const pick = value(runs[best]!) >= value(fixed) ? { run: runs[best]!, at: p.candidates[best]! } : { run: fixed, at: p.fixedDrop };
  return pick;
}

export interface BuyerLog {
  runs: number;
  /** The run after which each purchase was made, in order. */
  purchases: { run: number; family: Family; level: number; cost: number }[];
  /** Run on which each flag was first wetted (null: never). */
  flagRuns: (number | null)[];
  /** Run that wetted the post. */
  finishedOn: number | null;
  /** Longest stretch of runs with neither a purchase nor a new best. */
  longestWait: number;
  spray: number[];
  runUps: number[];
}

/**
 * The scripted buyer of section 6: after each run it buys, while it can, the next level whose
 * run-up gain per cost is best (gain measured with reference placements); otherwise it runs again.
 */
export function simulateBuyer(p: Physics, e: Economy, maxRuns = 200): BuyerLog {
  const owned: Owned = { mass: 0, impact: 0, aim: 0 };
  const maxLevel: Owned = { mass: e.costs.mass.length, impact: e.costs.impact.length, aim: e.costs.aim.length };
  const wet = p.flagHeights.map(() => false);
  const log: BuyerLog = { runs: 0, purchases: [], flagRuns: p.flagHeights.map(() => null), finishedOn: null, longestWait: 0, spray: [], runUps: [] };
  let spray = 0;
  let best = -Infinity;
  let wait = 0;
  for (let run = 1; run <= maxRuns; run++) {
    const { run: r } = referenceRun(p, owned, e);
    let earned = sprayFor(e, r.runUp);
    let news = false;
    r.flags.forEach((f, k) => {
      if (!wet[k] && flagWet(e, p.flagHeights[k]!, f)) {
        wet[k] = true;
        earned += e.flagBonus[k]!;
        log.flagRuns[k] = run;
        news = true;
      }
    });
    spray += earned;
    if (r.runUp > best + 1e-9) {
      best = r.runUp;
      news = true;
    }
    log.runs = run;
    log.spray.push(earned);
    log.runUps.push(r.runUp);
    if (wet[wet.length - 1]) {
      log.finishedOn = run;
      log.longestWait = Math.max(log.longestWait, wait);
      break;
    }
    // shop
    for (;;) {
      let pick: { family: Family; level: number; cost: number; value: number } | null = null;
      for (const family of FAMILIES) {
        if (owned[family] >= maxLevel[family]) continue;
        const cost = e.costs[family][owned[family]]!;
        const next = { ...owned, [family]: owned[family] + 1 };
        const gain = referenceRun(p, next, e).run.runUp - r.runUp;
        const value = Math.max(gain, 1e-6) / cost;
        if (!pick || value > pick.value) pick = { family, level: owned[family] + 1, cost, value };
      }
      if (!pick || pick.cost > spray) break;
      spray -= pick.cost;
      owned[pick.family] = pick.level;
      log.purchases.push({ run, family: pick.family, level: pick.level, cost: pick.cost });
      news = true;
    }
    wait = news ? 0 : wait + 1;
    log.longestWait = Math.max(log.longestWait, wait);
  }
  return log;
}

/** Pacing targets for the pond (docs/games/02-big-wave.md section 6, scaled to the slice). */
export const POND_TARGETS = {
  /** Finish between these runs. */
  finishRuns: [10, 16] as [number, number],
  /** Longest stretch with neither a purchase nor a new best. */
  longestWait: 3,
  /** The first purchase comes after the first run. */
  firstPurchaseRun: 1,
  /** Aim, the first idea-upgrade, is bought by this run (the slice exists to show it changing how you play)... */
  aimBy: 7,
  /** ...and at least this many runs are played with it before the post. */
  runsWithAim: 5,
};

function pacingLoss(p: Physics, e: Economy): number {
  const log = simulateBuyer(p, e);
  if (log.finishedOn === null) return 1e9;
  let loss = 0;
  const [lo, hi] = POND_TARGETS.finishRuns;
  const mid = (lo + hi) / 2;
  loss += Math.abs(log.finishedOn - mid) * 10;
  loss += Math.max(0, log.longestWait - (POND_TARGETS.longestWait - 1)) * 40;
  const first = log.purchases[0]?.run ?? 99;
  loss += Math.max(0, first - POND_TARGETS.firstPurchaseRun) * 100;
  // Aim early enough to be played with
  const aimRun = log.purchases.find((b) => b.family === 'aim')?.run ?? 99;
  loss += Math.max(0, aimRun - POND_TARGETS.aimBy) * 30;
  loss += Math.max(0, POND_TARGETS.runsWithAim - (log.finishedOn - aimRun)) * 30;
  // every purchase made before the finish: the post should be the reward for owning the ideas, not a shortcut
  loss += (e.costs.mass.length + e.costs.impact.length + e.costs.aim.length - log.purchases.length) * 15;
  // spread purchases: no two-run gap longer than 3
  let prev = 0;
  for (const b of log.purchases) {
    loss += Math.max(0, b.run - prev - 3) * 20;
    prev = b.run;
  }
  return loss;
}

const round = (x: number, step: number) => Math.max(step, Math.round(x / step) * step);

/**
 * Choose costs and rewards for a stage from its physics table. The reward curve is the spec's
 * starting formula, spray = round(scale * (runUp / unit) ^ power), with the unit set so that the
 * first run earns a little; costs are base * growth^n per family. The spec's 1.6 growth and 1.5
 * power were a starting point: on the pond, earnings rise about x2.6 per Mass level, so a small
 * search picks the power, the growth, the bases and the flag bonuses that best meet the pacing
 * targets. Deterministic: the same physics always gives the same economy.
 */
export function designEconomy(p: Physics, beachStep: number): Economy {
  const first = p.fixed[0]![0]!.runUp;
  const margin = +(beachStep / 2).toFixed(4);
  const levels = { mass: p.fixed.length - 1, impact: p.fixed[0]!.length - 1, aim: 1 };
  let bestE: Economy | null = null;
  let bestLoss = Infinity;
  for (const power of [1, 1.25, 1.5]) {
    const reward = { unit: round(first / 2, 0.005), power, scale: 10 };
    const firstEarn = sprayFor({ reward, flagBonus: [], costs: { mass: [], impact: [], aim: [] }, margin }, first);
    for (const growth of [1.6, 2, 2.5, 3, 3.5])
      for (const massBase of [1, 1.5, 2, 3].map((k) => round(firstEarn * k, 5)))
        for (const impactBase of [1.5, 2.5, 4, 6, 9].map((k) => round(firstEarn * k, 5)))
          for (const aimCost of [4, 8, 13, 20, 30, 45].map((k) => round(firstEarn * k, 5)))
            for (const bonus of [2, 4, 8].map((k) => round(firstEarn * k, 5))) {
              const e: Economy = {
                reward,
                margin,
                flagBonus: [bonus, bonus * 2, 0],
                costs: {
                  mass: Array.from({ length: levels.mass }, (_, n) => round(massBase * Math.pow(growth, n), 5)),
                  impact: Array.from({ length: levels.impact }, (_, n) => round(impactBase * Math.pow(growth, n), 5)),
                  aim: [aimCost],
                },
              };
              const loss = pacingLoss(p, e);
              if (loss < bestLoss) {
                bestLoss = loss;
                bestE = e;
              }
            }
  }
  return bestE!;
}
