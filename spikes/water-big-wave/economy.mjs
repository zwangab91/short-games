#!/usr/bin/env node
/* Big Wave tuning, economy half: reads the physics table the sweep wrote, picks costs and rewards
   with designEconomy() (games/big-wave/src/rules/economy.ts), plays the stage with the scripted
   buyer, and writes games/big-wave/content/tuning/<stage>.json plus this folder's REPORT.md.

   Usage:  node spikes/water-big-wave/economy.mjs [stage]   (after sweep.mjs; a few seconds)
   Exit code 1 if the pacing targets are missed. */
import { runnerImport } from 'vite';
import { readFileSync, writeFileSync } from 'node:fs';

const root = new URL('../../', import.meta.url).pathname;
const imp = async (p) => (await runnerImport(root + p, { root, configFile: false, logLevel: 'error' })).module;
const { designEconomy, simulateBuyer, referenceRun, sprayFor, POND_TARGETS } = await imp('games/big-wave/src/rules/economy.ts');
const { STAGES } = await imp('games/big-wave/src/rules/stages.ts');
const { stageHash } = await imp('games/big-wave/src/sim/setup.ts');

const id = process.argv[2] ?? 'pond';
const s = STAGES[id];
const physics = JSON.parse(readFileSync(root + `games/big-wave/content/tuning/${id}.physics.json`, 'utf8'));
if (physics.hash !== stageHash(s)) {
  console.error(`The physics table was made for a different ${id} (hash ${physics.hash}, stage now ${stageHash(s)}). Rerun sweep.mjs.`);
  process.exit(1);
}
const economy = designEconomy(physics, s.beachStep);
const buyer = simulateBuyer(physics, economy);

// the designer's reference placement for every level combination (what the buyer aims at)
const reference = physics.fixed.map((row, m) => row.map((_, i) => {
  const r = referenceRun(physics, { mass: m, impact: i, aim: 1 }, economy);
  return { at: r.at, runUp: r.run.runUp };
}));
const out = {
  note: 'Written by spikes/water-big-wave/economy.mjs from content/tuning/' + id + '.physics.json. Do not edit by hand.',
  stage: id, hash: physics.hash, dt: physics.dt, runSteps: physics.runSteps, flagHeights: physics.flagHeights,
  economy, reference, buyer: { runs: buyer.runs, finishedOn: buyer.finishedOn, longestWait: buyer.longestWait, purchases: buyer.purchases, flagRuns: buyer.flagRuns },
};
writeFileSync(root + `games/big-wave/content/tuning/${id}.json`, JSON.stringify(out, null, 1) + '\n');

const aimRun = buyer.purchases.find((b) => b.family === 'aim')?.run ?? 99;
const ok = buyer.finishedOn !== null && buyer.finishedOn >= POND_TARGETS.finishRuns[0] && buyer.finishedOn <= POND_TARGETS.finishRuns[1]
  && buyer.longestWait <= POND_TARGETS.longestWait && (buyer.purchases[0]?.run ?? 99) <= POND_TARGETS.firstPurchaseRun
  && aimRun <= POND_TARGETS.aimBy && buyer.finishedOn - aimRun >= POND_TARGETS.runsWithAim;
const cm = (m) => (m * 100).toFixed(1);
const lines = [];
lines.push(`# Big Wave tuning: ${id}`, '', `Written by \`spikes/water-big-wave/sweep.mjs\` and \`economy.mjs\` on ${new Date().toISOString().slice(0, 10)}. All run-ups come from WaterRef`,
  `(the CPU twin of the reference solver) on the stage's real grid (${s.nx} x ${s.ny} cells of ${s.cell} m), dt ${s.dt} s,`,
  `${physics.runSteps} steps (${s.runSeconds} s) per run. Run-up is the highest wet bed on the target shore above the still water.`, '');
lines.push('## Run-up by Mass and Impact, from the fixed drop point and from the best aim candidate (cm)', '');
lines.push('| Mass (m^3) | Impact radius (cells) | fixed point | best aimed | aimed at | peak depth (m) |', '|---|---|---|---|---|---|');
physics.fixed.forEach((row, m) => row.forEach((r, i) => {
  lines.push(`| ${s.mass[m]} | ${s.impact[i]} | ${cm(r.runUp)} | ${cm(reference[m][i].runUp)} | ${reference[m][i].at.join(', ')} | ${r.peakDepth} |`);
}));
lines.push('', `Flags stand at ${physics.flagHeights.map(cm).join(', ')} cm (the last is the finish post).`, '');
lines.push('## Economy chosen by designEconomy()', '', '```json', JSON.stringify(economy, null, 1), '```', '');
lines.push('## The scripted buyer', '', `Buys, whenever it can afford it, the next level with the best run-up gain per cost; aims at the reference point once it owns Aim.`, '');
lines.push('| Run | Run-up (cm) | Earned | Purchases after it |', '|---|---|---|---|');
buyer.runUps.forEach((u, k) => {
  const bought = buyer.purchases.filter((b) => b.run === k + 1).map((b) => `${b.family} ${b.level} (${b.cost})`).join(', ');
  lines.push(`| ${k + 1} | ${cm(u)} | ${buyer.spray[k]} | ${bought} |`);
});
lines.push('', `Finished on run ${buyer.finishedOn}; flags first wetted on runs ${buyer.flagRuns.join(', ')}; longest wait with neither a purchase nor a new best: ${buyer.longestWait} runs.`,
  `Targets: finish in runs ${POND_TARGETS.finishRuns.join(' to ')}, wait at most ${POND_TARGETS.longestWait}, first purchase after run ${POND_TARGETS.firstPurchaseRun}, Aim by run ${POND_TARGETS.aimBy} (bought after run ${aimRun}) with at least ${POND_TARGETS.runsWithAim} runs played with it. **${ok ? 'Met' : 'MISSED'}.**`, '');
writeFileSync(root + 'spikes/water-big-wave/REPORT.md', lines.join('\n'));
console.log(lines.slice(-24).join('\n'));
process.exit(ok ? 0 : 1);
