#!/usr/bin/env node
/* Big Wave tuning sweep, physics half: runs WaterRef (the CPU twin of the reference solver) in
   Node on a stage's real grid, terrain and dt, for every Mass and Impact level, from the fixed drop
   point and from a grid of aim candidates. Writes games/big-wave/content/tuning/<stage>.json.

   Usage:  node spikes/water-big-wave/sweep.mjs [stage]     (pond: about 5 minutes)
   Then:   node spikes/water-big-wave/economy.mjs [stage]   (seconds; costs, rewards, pacing)

   The game reads the JSON; game tests fail when the terrain or the stage constants change without
   a new sweep (the JSON records a hash of both). Tuning is valid only for the dt it was made with. */
import { runnerImport } from 'vite';
import { writeFileSync, mkdirSync } from 'node:fs';

const root = new URL('../../', import.meta.url).pathname;
const imp = async (p) => (await runnerImport(root + p, { root, configFile: false, logLevel: 'error' })).module;
const { WaterRef } = await imp('water/src/index.ts');
const { STAGES, stageBed } = await imp('games/big-wave/src/rules/stages.ts');
const { stageHash, splashFor, flagRegion, runSteps, aimAllowed } = await imp('games/big-wave/src/sim/setup.ts');

const id = process.argv[2] ?? 'pond';
const s = STAGES[id];
if (!s) throw new Error('unknown stage ' + id);
const bed = stageBed(s);

function run(drop, mass, impact) {
  const depth = bed.map((b) => Math.max(0, s.level - b));
  const w = new WaterRef({ nx: s.nx, ny: s.ny, cell: s.cell, bed, depth, friction: s.friction, wetDepth: s.wetDepth });
  w.resetHighWater();
  const sp = splashFor(s, { mass, impact }, drop);
  w.splash(sp.cx, sp.cy, sp.volume, sp.radius);
  let dmax = 0;
  for (const d of w.depth) dmax = Math.max(dmax, d);
  const n = runSteps(s);
  for (let i = 0; i < n; i++) w.step(s.dt);
  const runUp = w.highestWetBed(s.targetShore) - s.level;
  const flags = s.flags.map((f) => w.highestWetBed(flagRegion(s, f)) - s.level);
  return { runUp: +runUp.toFixed(4), flags: flags.map((f) => (Number.isFinite(f) ? +f.toFixed(4) : null)), peakDepth: +dmax.toFixed(3) };
}

const candidates = [];
for (let y = 18; y <= 94; y += 8) for (let x = 64; x <= 96; x += 8) if (aimAllowed(s, bed, x, y)) candidates.push([x, y]);

const t0 = Date.now();
const fixed = [];
const aimed = [];
for (let m = 0; m < s.mass.length; m++) {
  fixed.push([]);
  aimed.push([]);
  for (let i = 0; i < s.impact.length; i++) {
    fixed[m].push(run(s.fixedDrop, m, i));
    aimed[m].push(candidates.map((p) => run(p, m, i)));
    process.stdout.write(`mass ${m} impact ${i}: fixed run-up ${fixed[m][i].runUp} m, best aimed ${Math.max(...aimed[m][i].map((r) => r.runUp))} m  (${((Date.now() - t0) / 1000).toFixed(0)} s)\n`);
  }
}
const flagHeights = s.flags.map((f) => +(bed[f.y * s.nx + f.x] - s.level).toFixed(4));
const out = {
  note: 'Written by spikes/water-big-wave/sweep.mjs from WaterRef. Do not edit by hand: rerun the sweep, then economy.mjs.',
  stage: id, hash: stageHash(s), dt: s.dt, runSteps: runSteps(s), wetDepth: s.wetDepth,
  flagHeights, fixedDrop: s.fixedDrop, candidates, fixed, aimed,
};
mkdirSync(root + 'games/big-wave/content/tuning', { recursive: true });
writeFileSync(root + `games/big-wave/content/tuning/${id}.physics.json`, JSON.stringify(out, null, 1) + '\n');
console.log(`wrote games/big-wave/content/tuning/${id}.physics.json in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
