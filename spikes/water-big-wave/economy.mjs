#!/usr/bin/env node
/* Big Wave tuning, economy half: reads the physics table the sweep wrote, picks costs and rewards
   with designEconomy() (games/big-wave/src/rules/economy.ts), plays the stage with the scripted
   buyer, and writes games/big-wave/content/tuning/<stage>.json plus the stage's section of this
   folder's REPORT.md.

   Usage:  node spikes/water-big-wave/economy.mjs [stage]   (after sweep.mjs; a few seconds)
   Exit code 1 if the pacing targets are missed. */
import { runnerImport } from 'vite';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const root = new URL('../../', import.meta.url).pathname;
const imp = async (p) => (await runnerImport(root + p, { root, configFile: false, logLevel: 'error' })).module;
const { designEconomy, simulateBuyer, referenceRun, startOwned, TARGETS } = await imp('games/big-wave/src/rules/economy.ts');
const { STAGES } = await imp('games/big-wave/src/rules/stages.ts');
const { stageHash } = await imp('games/big-wave/src/sim/setup.ts');

const id = process.argv[2] ?? 'pond';
const s = STAGES[id];
const T = TARGETS[id];
const physics = JSON.parse(readFileSync(root + `games/big-wave/content/tuning/${id}.physics.json`, 'utf8'));
if (physics.hash !== stageHash(s)) {
  console.error(`The physics table was made for a different ${id} (hash ${physics.hash}, stage now ${stageHash(s)}). Rerun sweep.mjs.`);
  process.exit(1);
}
const economy = designEconomy(physics, s);
const start = startOwned(s);
const buyer = simulateBuyer(physics, economy, start);

// the designer's reference placement for every level combination (what the scripted buyer aims at),
// reference[reflector][funnel][mass][impact]
const reflectorLevels = physics.reflected?.length ?? 0;
const funnelLevels = physics.funneled?.[0]?.length ?? 0;
const reference = Array.from({ length: reflectorLevels + 1 }, (_, r) => Array.from({ length: funnelLevels + 1 }, (_, f) => physics.fixed.map((row, m) => row.map((_, i) => {
  const ref = referenceRun(physics, { mass: m, impact: i, aim: 1, reflector: r, funnel: f }, economy);
  return { at: ref.at, runUp: ref.run.runUp, flags: ref.run.flags };
}))));
const out = {
  note: 'Written by spikes/water-big-wave/economy.mjs from content/tuning/' + id + '.physics.json. Do not edit by hand.',
  stage: id, hash: physics.hash, dt: physics.dt, runSteps: physics.runSteps, flagHeights: physics.flagHeights,
  economy, reference, buyer: { runs: buyer.runs, finishedOn: buyer.finishedOn, longestWait: buyer.longestWait, purchases: buyer.purchases, flagRuns: buyer.flagRuns },
};
writeFileSync(root + `games/big-wave/content/tuning/${id}.json`, JSON.stringify(out, null, 1) + '\n');

const ideaRun = buyer.purchases.find((b) => b.family === T.idea)?.run ?? 99;
const ok = buyer.finishedOn !== null && buyer.finishedOn >= T.finishRuns[0] && buyer.finishedOn <= T.finishRuns[1]
  && buyer.longestWait <= T.longestWait && (buyer.purchases[0]?.run ?? 99) <= T.firstPurchaseRun
  && ideaRun <= T.ideaBy && buyer.finishedOn - ideaRun >= T.runsWithIdea;
const inCm = s.displayStep < 0.1;
const unit = inCm ? 'cm' : 'm';
const fmt = (m) => (inCm ? (m * 100).toFixed(1) : m.toFixed(2));
const lines = [];
lines.push(`## ${id[0].toUpperCase() + id.slice(1)}`, '', `Written by \`sweep.mjs\` and \`economy.mjs\` on ${new Date().toISOString().slice(0, 10)}. All run-ups come from WaterRef`,
  `(the CPU twin of the reference solver) on the stage's real grid (${s.nx} x ${s.ny} cells of ${s.cell} m), dt ${s.dt} s,`,
  `${physics.runSteps} steps (${s.runSeconds} s) per run. Run-up is the highest wet bed on the target shore above the still water.`,
  `${physics.candidates.length} aim points tried.${start.aim ? ' Aim is owned from the start.' : ''}`, '');
lines.push(`### Run-up by level, from the fixed drop point and from the best aim point (${unit})`, '');
lines.push(`| Mass (m^3) | Impact radius (cells) |${reflectorLevels ? ' Reflector |' : ''}${funnelLevels ? ' Funnel |' : ''} fixed point | best aimed | aimed at | peak depth (m) |`,
  `|---|---|${reflectorLevels ? '---|' : ''}${funnelLevels ? '---|' : ''}---|---|---|---|`);
for (let fl = 0; fl <= funnelLevels; fl++)
  for (let r = 0; r <= reflectorLevels; r++)
    physics.fixed.forEach((row, m) => row.forEach((f, i) => {
      const ref = reference[r][fl][m][i];
      const walls = (reflectorLevels ? ` ${r ? s.reflector.halfWidth[r - 1] + ' cells' : 'none'} |` : '') + (funnelLevels ? ` ${fl ? 'level ' + fl : 'none'} |` : '');
      lines.push(`| ${s.mass[m]} | ${s.impact[i]} |${walls} ${r || fl ? '' : fmt(f.runUp)} | ${fmt(ref.runUp)} | ${ref.at.join(', ')} | ${f.peakDepth} |`);
    }));
lines.push('', `Flags stand at ${physics.flagHeights.map(fmt).join(', ')} ${unit} (the last is the finish).`, '');
lines.push('### Economy chosen by designEconomy()', '', '```json', JSON.stringify(economy, null, 1), '```', '');
lines.push('### The scripted buyer', '', 'Buys, whenever it can afford it, the next level with the best run-up gain per cost; aims at the reference point once it owns Aim.', '');
lines.push(`| Run | Run-up (${unit}) | Earned | Purchases after it |`, '|---|---|---|---|');
buyer.runUps.forEach((u, k) => {
  const bought = buyer.purchases.filter((b) => b.run === k + 1).map((b) => `${b.family} ${b.level} (${b.cost})`).join(', ');
  lines.push(`| ${k + 1} | ${fmt(u)} | ${buyer.spray[k]} | ${bought} |`);
});
lines.push('', `Finished on run ${buyer.finishedOn}; flags first wetted on runs ${buyer.flagRuns.join(', ')}; longest wait with neither a purchase nor a new best: ${buyer.longestWait} runs.`,
  `Targets: finish in runs ${T.finishRuns.join(' to ')}, wait at most ${T.longestWait}, first purchase after run ${T.firstPurchaseRun}, ${T.idea} by run ${T.ideaBy} (bought after run ${ideaRun}) with at least ${T.runsWithIdea} runs played with it. **${ok ? 'Met' : 'MISSED'}.**`, '');

// replace this stage's section of REPORT.md, keep the others
const reportPath = root + 'spikes/water-big-wave/REPORT.md';
const head = '# Big Wave tuning\n\nOne section per stage, each rewritten by `node spikes/water-big-wave/economy.mjs <stage>` (`npm run spike -w games/big-wave` runs every stage).\n';
let report = existsSync(reportPath) ? readFileSync(reportPath, 'utf8') : head;
if (!report.includes('<!-- stage:')) report = head; // the old single-stage format
const open = `<!-- stage:${id} -->`;
const close = `<!-- /stage:${id} -->`;
const section = `${open}\n${lines.join('\n')}\n${close}`;
if (report.includes(open)) report = report.slice(0, report.indexOf(open)) + section + report.slice(report.indexOf(close) + close.length);
else report = report.trimEnd() + '\n\n' + section + '\n';
const order = Object.keys(STAGES);
const parts = order.map((k) => {
  const a = report.indexOf(`<!-- stage:${k} -->`);
  const b = report.indexOf(`<!-- /stage:${k} -->`);
  return a >= 0 ? report.slice(a, b + `<!-- /stage:${k} -->`.length) : null;
}).filter(Boolean);
writeFileSync(reportPath, head + '\n' + parts.join('\n\n') + '\n');
console.log(lines.slice(-24).join('\n'));
process.exit(ok ? 0 : 1);
