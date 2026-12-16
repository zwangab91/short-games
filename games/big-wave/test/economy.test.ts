/* The game's tuning must be exactly what the scripts produce (CLAUDE.md rule 4): for every stage this
   test recomputes the economy and the reference placements from the physics table and fails if the
   committed table, the stage or the code disagree. It also replays the scripted buyer against the
   stage's pacing targets. */
import { describe, expect, it } from 'vitest';
import fjordPhysics from '../content/tuning/fjord.physics.json';
import fjordTuning from '../content/tuning/fjord.json';
import lakePhysics from '../content/tuning/lake.physics.json';
import lakeTuning from '../content/tuning/lake.json';
import pondPhysics from '../content/tuning/pond.physics.json';
import pondTuning from '../content/tuning/pond.json';
import { designEconomy, referenceRun, simulateBuyer, startOwned, TARGETS, type Economy, type Owned, type Physics, type RunResult } from '../src/rules/economy';
import { STAGES, stageBed, type StageKey } from '../src/rules/stages';
import { flagHeight, runSteps, stageHash } from '../src/sim/setup';

const TABLES: Record<StageKey, { physics: Physics; tuning: typeof pondTuning }> = {
  pond: { physics: pondPhysics as unknown as Physics, tuning: pondTuning },
  lake: { physics: lakePhysics as unknown as Physics, tuning: lakeTuning as unknown as typeof pondTuning },
  fjord: { physics: fjordPhysics as unknown as Physics, tuning: fjordTuning as unknown as typeof pondTuning },
};

/** Every swept run at these wall levels, Mass and Impact: what the scripted buyer chooses among. */
function runsAt(P: Physics, reflector: number, funnel: number, mass: number, impact: number): RunResult[] {
  if (funnel > 0) return P.funneled![reflector]![funnel - 1]![mass]![impact]!;
  if (reflector > 0) return P.reflected![reflector - 1]![mass]![impact]!;
  return P.aimed[mass]![impact]!.concat(P.fixed[mass]![impact]!);
}

describe.each(Object.keys(STAGES) as StageKey[])('%s tuning', (id) => {
  const s = STAGES[id];
  const { physics: P, tuning } = TABLES[id];
  const econ = tuning.economy as Economy;
  const post = P.flagHeights.length - 1;
  const postWet = (flags: (number | null)[], e: Economy) => (flags[post] ?? -Infinity) >= P.flagHeights[post]! - e.margin;

  it('was made for this stage, this dt and these flags', () => {
    expect(P.hash).toBe(stageHash(s));
    expect(tuning.hash).toBe(P.hash);
    expect(P.dt).toBe(s.dt);
    expect(P.runSteps).toBe(runSteps(s));
    const bed = stageBed(s);
    s.flags.forEach((f, k) => expect(P.flagHeights[k]).toBeCloseTo(flagHeight(s, bed, f), 4));
    expect(P.fixed.length).toBe(s.mass.length);
    expect(P.fixed[0]!.length).toBe(s.impact.length);
    expect(P.reflected?.length ?? 0).toBe(s.reflector?.halfWidth.length ?? 0);
    expect(P.funneled?.[0]?.length ?? 0).toBe(s.funnel?.mouths.length ?? 0);
  });

  it('the economy and the reference placements are what the script makes of the physics', () => {
    const e = designEconomy(P, s);
    expect(e).toEqual(tuning.economy);
    expect(tuning.reference.length).toBe((P.reflected?.length ?? 0) + 1);
    tuning.reference.forEach((byFunnel, r) => {
      expect(byFunnel.length).toBe((P.funneled?.[0]?.length ?? 0) + 1);
      byFunnel.forEach((byMass, f) =>
        byMass.forEach((byImpact, m) =>
          byImpact.forEach((ref, i) => {
            const want = referenceRun(P, { mass: m, impact: i, aim: 1, reflector: r, funnel: f }, e);
            expect(ref.at).toEqual(want.at);
            expect(ref.runUp).toBe(want.run.runUp);
          }),
        ),
      );
    });
  });

  it('the scripted buyer meets the pacing targets', () => {
    const T = TARGETS[id];
    const log = simulateBuyer(P, econ, startOwned(s));
    expect(log.finishedOn).not.toBeNull();
    expect(log.finishedOn!).toBeGreaterThanOrEqual(T.finishRuns[0]);
    expect(log.finishedOn!).toBeLessThanOrEqual(T.finishRuns[1]);
    expect(log.longestWait).toBeLessThanOrEqual(T.longestWait);
    expect(log.purchases[0]!.run).toBeLessThanOrEqual(T.firstPurchaseRun);
    const ideaRun = log.purchases.find((b) => b.family === T.idea)!.run;
    expect(ideaRun).toBeLessThanOrEqual(T.ideaBy);
    expect(log.finishedOn! - ideaRun).toBeGreaterThanOrEqual(T.runsWithIdea);
    expect(log.finishedOn).toBe(tuning.buyer.finishedOn);
  });

  const everything: Owned = { mass: econ.costs.mass.length, impact: econ.costs.impact.length, aim: 1, reflector: econ.costs.reflector.length, funnel: econ.costs.funnel.length };

  it('no dead ends: owning everything finishes the stage, and every run earns something', () => {
    const all = everything;
    expect(postWet(referenceRun(P, all, econ).run.flags, econ)).toBe(true);
    expect(referenceRun(P, startOwned(s), econ).run.runUp).toBeGreaterThan(0);
  });

  it("the stage's new idea is needed: without it the finish stays dry, whatever else is owned", () => {
    const idea = TARGETS[id].idea;
    const without: Owned = { ...everything, [idea]: 0 };
    if (without.aim === 0) {
      expect(postWet(P.fixed[without.mass]![without.impact]!.flags, econ)).toBe(false);
      return;
    }
    // every lower level of the other wall families too: a smaller reflector must not do what the idea does
    for (let r = 0; r <= without.reflector; r++)
      for (let f = 0; f <= without.funnel; f++)
        for (const run of runsAt(P, r, f, without.mass, without.impact)) expect(postWet(run.flags, econ)).toBe(false);
  });
});
