#!/usr/bin/env node
/* Does dredging help on the fjord? The spec's "Funnel and dredge" family lowers the bed along a
   stroke as well as raising banks. This measures the dredge half before anyone builds it, as
   spikes/water-ref/focus.py measured resonance: WaterRef in Node on the fjord's real grid, terrain
   and dt, from the sweep's best aim point for each set-up, with the foreshore (every wet cell from
   x 176 to the shoreline at x 200, where the bed climbs from 150 m deep to the beach) deepened by
   40 or 80 m in three shapes:

     axis   a channel 7 cells wide along the fjord's axis (y 45 to 51)
     sides  the two strips beside it (4 to 12 cells off the axis), leaving the axis shallow: a lens
     all    the whole foreshore across the fjord

   Usage: node spikes/water-big-wave/dredge.mjs [--workers n]   (28 runs, under a minute on 4 cores)
   Writes spikes/water-big-wave/dredge.json and DREDGE.md (economy.mjs owns REPORT.md). */
import { runnerImport } from 'vite';
import { writeFileSync, readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';

const root = new URL('../../', import.meta.url).pathname;
const args = process.argv.slice(2);
const opt = (name) => {
  const k = args.indexOf(name);
  return k >= 0 ? args[k + 1] : undefined;
};

const SHAPES = {
  none: () => false,
  axis: (y) => Math.abs(y - 48) <= 3,
  sides: (y) => Math.abs(y - 48) >= 4 && Math.abs(y - 48) <= 12,
  all: () => true,
};
const X0 = 176;
const X1 = 199;

async function run(job) {
  const imp = async (p) => (await runnerImport(root + p, { root, configFile: false, logLevel: 'error' })).module;
  const { WaterRef } = await imp('water/src/index.ts');
  const { FJORD: s, stageBed } = await imp('games/big-wave/src/rules/stages.ts');
  const { wallsBed, splashFor, runSteps } = await imp('games/big-wave/src/sim/setup.ts');
  const base = Float64Array.from(stageBed(s));
  let cells = 0;
  for (let y = 0; y < s.ny; y++)
    for (let x = X0; x <= X1; x++) {
      const c = y * s.nx + x;
      if (base[c] < s.level && SHAPES[job.shape](y)) {
        base[c] -= job.depth;
        cells++;
      }
    }
  const bed = wallsBed(s, base, job.at, { reflector: job.r, funnel: job.f });
  const w = new WaterRef({ nx: s.nx, ny: s.ny, cell: s.cell, bed, depth: bed.map((b) => Math.max(0, s.level - b)), friction: s.friction, wetDepth: s.wetDepth });
  w.resetHighWater();
  const sp = splashFor(s, { mass: job.m, impact: job.i }, job.at);
  w.splash(sp.cx, sp.cy, sp.volume, sp.radius);
  for (let k = 0, n = runSteps(s); k < n; k++) w.step(s.dt);
  return { ...job, cells, earth: cells * s.cell * s.cell * job.depth, runUp: w.highestWetBed(s.targetShore) - s.level };
}

if (opt('--job')) {
  process.stdout.write(JSON.stringify(await run(JSON.parse(opt('--job')))) + '\n');
} else {
  const tuning = JSON.parse(readFileSync(root + 'games/big-wave/content/tuning/fjord.json', 'utf8'));
  // [mass, impact, reflector, funnel]: mid and full Mass, without and with the funnel and the reflector
  const sets = [[3, 1, 0, 0], [3, 1, 0, 1], [4, 2, 0, 1], [4, 2, 3, 3]];
  const jobs = [];
  for (const [m, i, r, f] of sets) {
    const at = tuning.reference[r][f][m][i].at;
    jobs.push({ m, i, r, f, at, shape: 'none', depth: 0 });
    for (const depth of [40, 80]) for (const shape of ['axis', 'sides', 'all']) jobs.push({ m, i, r, f, at, shape, depth });
  }
  const workers = Number(opt('--workers') ?? Math.min(4, availableParallelism()));
  const me = fileURLToPath(import.meta.url);
  const results = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: workers }, async () => {
      while (next < jobs.length) {
        const job = jobs[next++];
        const out = await new Promise((res, rej) => {
          let text = '';
          const p = spawn(process.execPath, [me, '--job', JSON.stringify(job)], { stdio: ['ignore', 'pipe', 'inherit'] });
          p.stdout.on('data', (d) => (text += d));
          p.on('exit', (code) => (code === 0 ? res(JSON.parse(text)) : rej(new Error('job failed: ' + JSON.stringify(job)))));
        });
        results.push(out);
      }
    }),
  );
  const key = (j) => `${j.m}:${j.i}:${j.r}:${j.f}`;
  const plain = new Map(results.filter((j) => j.shape === 'none').map((j) => [key(j), j.runUp]));
  for (const j of results) j.gain = j.runUp / plain.get(key(j));
  results.sort((a, b) => sets.findIndex((s) => s.join(':') === key(a)) - sets.findIndex((s) => s.join(':') === key(b)) || a.depth - b.depth || a.shape.localeCompare(b.shape));
  writeFileSync(new URL('dredge.json', import.meta.url), JSON.stringify(results, null, 1) + '\n');
  const gains = results.filter((j) => j.shape !== 'none').map((j) => j.gain);
  const lo = Math.min(...gains);
  const hi = Math.max(...gains);
  const best = results.filter((j) => j.gain === hi).sort((a, b) => a.earth - b.earth)[0];
  const md = [
    '# Big Wave: dredging the fjord, measured',
    '',
    'Written by `node spikes/water-big-wave/dredge.mjs`. WaterRef on the fjord (256 x 96 cells of 20 m, dt 0.08 s, 130 s a run), from the sweep\'s best aim point for each set-up. The foreshore is every wet cell from x 176 to the shoreline at x 200, where the bed climbs from 150 m deep to the beach. Dredges: `axis`, a channel 7 cells wide along the fjord\'s axis; `sides`, the strips 4 to 12 cells either side of it, leaving the axis shallow (a lens); `all`, the whole foreshore. Run-up is the highest wet ground on the scored strip, so it moves in steps of one valley cell (about 5.5 m of height).',
    '',
    '| Mass | Impact | Reflector | Funnel | Dredge | Earth moved (million m^3) | Run-up (m) | Against none |',
    '|---|---|---|---|---|---|---|---|',
    ...results.map((j) => `| ${j.m} | ${j.i} | ${j.r} | ${j.f} | ${j.shape === 'none' ? 'none' : `${j.shape}, ${j.depth} m`} | ${(j.earth / 1e6).toFixed(1)} | ${j.runUp.toFixed(2)} | x${j.gain.toFixed(3)} |`),
    '',
    `Dredging changes run-up by x${lo.toFixed(3)} to x${hi.toFixed(3)}. The best case (${best.shape}, ${best.depth} m, at Mass ${best.m}, Impact ${best.i}) moves ${(best.earth / 1e6).toFixed(1)} million m^3 of earth.`,
    '',
  ];
  writeFileSync(new URL('DREDGE.md', import.meta.url), md.join('\n'));
  console.log(md.slice(-3).join('\n'));
}
