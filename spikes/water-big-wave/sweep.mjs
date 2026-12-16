#!/usr/bin/env node
/* Big Wave tuning sweep, physics half: runs WaterRef (the CPU twin of the reference solver) in
   Node on a stage's real grid, terrain and dt, for every Mass, Impact and Reflector level, from the
   fixed drop point and from the stage's grid of aim candidates. Writes
   games/big-wave/content/tuning/<stage>.physics.json.

   Usage:  node spikes/water-big-wave/sweep.mjs [stage] [--workers n]   (pond about 2 minutes on 4 cores, lake about 8)
   Then:   node spikes/water-big-wave/economy.mjs [stage]               (seconds; costs, rewards, pacing)

   The work is split over worker processes (default: one per core, at most 4); every run is
   independent and deterministic, so the result does not depend on the split. The game's tests fail
   when the terrain or the stage constants change without a new sweep (the JSON records a hash of
   both). Tuning is valid only for the dt it was made with. */
import { runnerImport } from 'vite';
import { writeFileSync, mkdirSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';

const root = new URL('../../', import.meta.url).pathname;
const imp = async (p) => (await runnerImport(root + p, { root, configFile: false, logLevel: 'error' })).module;
const { WaterRef } = await imp('water/src/index.ts');
const { STAGES, stageBed } = await imp('games/big-wave/src/rules/stages.ts');
const { stageHash, splashFor, flagRegion, runSteps, aimAllowed, reflectorBed } = await imp('games/big-wave/src/sim/setup.ts');

const args = process.argv.slice(2);
const opt = (name) => {
  const k = args.indexOf(name);
  return k >= 0 ? args[k + 1] : undefined;
};
const id = args.find((a) => !a.startsWith('--') && args[args.indexOf(a) - 1] !== '--workers' && args[args.indexOf(a) - 1] !== '--part') ?? 'pond';
const s = STAGES[id];
if (!s) throw new Error('unknown stage ' + id);
const bed = stageBed(s);
const reflectorLevels = s.reflector ? s.reflector.halfWidth.length : 0;

function run(drop, mass, impact, reflector) {
  const b = reflectorBed(s, bed, drop, reflector);
  const depth = b.map((v) => Math.max(0, s.level - v));
  const w = new WaterRef({ nx: s.nx, ny: s.ny, cell: s.cell, bed: b, depth, friction: s.friction, wetDepth: s.wetDepth });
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
const [x0, x1, xs] = s.aimGrid.xs;
const [y0, y1, ys] = s.aimGrid.ys;
for (let y = y0; y <= y1; y += ys) for (let x = x0; x <= x1; x += xs) if (aimAllowed(s, bed, x, y)) candidates.push([x, y]);

// one job per (mass, impact, reflector) level: the fixed point (reflector 0 only) and every candidate
const jobs = [];
for (let r = 0; r <= reflectorLevels; r++) for (let m = 0; m < s.mass.length; m++) for (let i = 0; i < s.impact.length; i++) jobs.push({ m, i, r });

const part = opt('--part');
if (part !== undefined) {
  // worker: run every n-th job from k, print one JSON line per job
  const [k, n] = part.split('/').map(Number);
  for (let j = k; j < jobs.length; j += n) {
    const { m, i, r } = jobs[j];
    const res = { j, fixed: r === 0 ? run(s.fixedDrop, m, i, 0) : null, aimed: candidates.map((p) => run(p, m, i, r)) };
    process.stdout.write(JSON.stringify(res) + '\n');
  }
  process.exit(0);
}

const workers = Math.max(1, Math.min(Number(opt('--workers') ?? Math.min(4, availableParallelism())), jobs.length));
const t0 = Date.now();
const results = new Array(jobs.length);
const self = fileURLToPath(import.meta.url);
await Promise.all(
  Array.from({ length: workers }, (_, k) => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [self, id, '--part', `${k}/${workers}`], { stdio: ['ignore', 'pipe', 'inherit'] });
    let buf = '';
    child.stdout.on('data', (d) => {
      buf += d;
      let nl;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const res = JSON.parse(buf.slice(0, nl));
        buf = buf.slice(nl + 1);
        results[res.j] = res;
        const { m, i, r } = jobs[res.j];
        const best = Math.max(...res.aimed.map((a) => a.runUp));
        process.stdout.write(`mass ${m} impact ${i} reflector ${r}: ${res.fixed ? `fixed run-up ${res.fixed.runUp} m, ` : ''}best aimed ${best} m  (${((Date.now() - t0) / 1000).toFixed(0)} s)\n`);
      }
    });
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`worker ${k} exited with ${code}`))));
  })),
);

const at = (m, i, r) => results[jobs.findIndex((q) => q.m === m && q.i === i && q.r === r)];
const fixed = s.mass.map((_, m) => s.impact.map((_, i) => at(m, i, 0).fixed));
const aimed = s.mass.map((_, m) => s.impact.map((_, i) => at(m, i, 0).aimed));
const reflected = Array.from({ length: reflectorLevels }, (_, r) => s.mass.map((_, m) => s.impact.map((_, i) => at(m, i, r + 1).aimed)));
const flagHeights = s.flags.map((f) => +(bed[f.y * s.nx + f.x] - s.level).toFixed(4));
const out = {
  note: 'Written by spikes/water-big-wave/sweep.mjs from WaterRef. Do not edit by hand: rerun the sweep, then economy.mjs.',
  stage: id, hash: stageHash(s), dt: s.dt, runSteps: runSteps(s), wetDepth: s.wetDepth,
  flagHeights, fixedDrop: s.fixedDrop, candidates, fixed, aimed,
  ...(reflectorLevels ? { reflected } : {}),
};
mkdirSync(root + 'games/big-wave/content/tuning', { recursive: true });
writeFileSync(root + `games/big-wave/content/tuning/${id}.physics.json`, JSON.stringify(out, null, 1) + '\n');
console.log(`wrote games/big-wave/content/tuning/${id}.physics.json in ${((Date.now() - t0) / 1000).toFixed(0)} s with ${workers} workers`);
