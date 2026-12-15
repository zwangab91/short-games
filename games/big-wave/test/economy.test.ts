/* The game's tuning must be exactly what the scripts produce (CLAUDE.md rule 4): this test
   recomputes the economy from the physics table and fails if the committed table, the stage or the
   code disagree. It also replays the scripted buyer against the pacing targets. */
import { describe, expect, it } from 'vitest';
import physics from '../content/tuning/pond.physics.json';
import tuning from '../content/tuning/pond.json';
import { designEconomy, POND_TARGETS, simulateBuyer, type Physics } from '../src/rules/economy';
import { POND, stageBed } from '../src/rules/stages';
import { flagHeight, runSteps, stageHash } from '../src/sim/setup';

const P = physics as unknown as Physics;

describe('pond tuning', () => {
  it('was made for this pond, this dt and these flags', () => {
    expect(P.hash).toBe(stageHash(POND));
    expect(tuning.hash).toBe(P.hash);
    expect(P.dt).toBe(POND.dt);
    expect(P.runSteps).toBe(runSteps(POND));
    const bed = stageBed(POND);
    POND.flags.forEach((f, k) => expect(P.flagHeights[k]).toBeCloseTo(flagHeight(POND, bed, f), 4));
    expect(P.fixed.length).toBe(POND.mass.length);
    expect(P.fixed[0]!.length).toBe(POND.impact.length);
  });

  it('the economy in content/tuning/pond.json is what designEconomy() makes of the physics', () => {
    expect(designEconomy(P, POND.beachStep)).toEqual(tuning.economy);
  });

  it('the scripted buyer meets the pacing targets', () => {
    const log = simulateBuyer(P, designEconomy(P, POND.beachStep));
    expect(log.finishedOn).not.toBeNull();
    expect(log.finishedOn!).toBeGreaterThanOrEqual(POND_TARGETS.finishRuns[0]);
    expect(log.finishedOn!).toBeLessThanOrEqual(POND_TARGETS.finishRuns[1]);
    expect(log.longestWait).toBeLessThanOrEqual(POND_TARGETS.longestWait);
    expect(log.purchases[0]!.run).toBe(1);
    const aimRun = log.purchases.find((b) => b.family === 'aim')!.run;
    expect(aimRun).toBeLessThanOrEqual(POND_TARGETS.aimBy);
    expect(log.finishedOn! - aimRun).toBeGreaterThanOrEqual(POND_TARGETS.runsWithAim);
  });

  it('no dead ends: every order of purchases finishes the pond', () => {
    const e = designEconomy(P, POND.beachStep);
    const all = { mass: e.costs.mass.length, impact: e.costs.impact.length, aim: 1 };
    const tallest = P.aimed[all.mass]![all.impact]!;
    const best = Math.max(...tallest.map((r) => r.flags[r.flags.length - 1] ?? -1));
    expect(best).toBeGreaterThanOrEqual(P.flagHeights[P.flagHeights.length - 1]! - e.margin);
    // and every run earns something, so any order of buying reaches that state
    expect(P.fixed[0]![0]!.runUp).toBeGreaterThan(0);
  });

  it('Aim is needed: the post stays dry from the fixed point even with everything else bought', () => {
    const top = P.fixed[P.fixed.length - 1]![P.fixed[0]!.length - 1]!;
    const post = top.flags[top.flags.length - 1];
    expect(post === null || post < P.flagHeights[P.flagHeights.length - 1]! - tuning.economy.margin).toBe(true);
  });
});
