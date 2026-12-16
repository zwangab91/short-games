#!/usr/bin/env node
/* Exploration for the fjord (stage 3), not a check. A long fjord of 20 m cells, 150 m deep, closed
   at the west, with a valley at its head (east) rising to the tree line. How high does a fall get
   up the valley, and how much do a reflector behind the drop and a funnel (two walls on the head's
   flats, converging on the valley) add? Prints a table.
   Usage: node spikes/water-big-wave/fjord-explore.mjs ['[[x,y],...]' '[[massLevel,impactLevel],...]' '[funnel levels]' '[reflector levels]'] */
import { runnerImport } from 'vite';

const root = new URL('../../', import.meta.url).pathname;
const imp = async (p) => (await runnerImport(root + p, { root, configFile: false, logLevel: 'error' })).module;
const { WaterRef } = await imp('water/src/index.ts');
const { FJORD, stageBed } = await imp('games/big-wave/src/rules/stages.ts');
const { wallsBed, funnelCells, reflectorCells, splashFor, runSteps } = await imp('games/big-wave/src/sim/setup.ts');

const s = process.env.RUNSECONDS ? { ...FJORD, runSeconds: Number(process.env.RUNSECONDS) } : FJORD;
const base = stageBed(s);
function run(drop, mass, impact, reflector, funnel) {
  const bed = wallsBed(s, base, drop, { reflector, funnel });
  const walls = new Set([...funnelCells(s, funnel), ...reflectorCells(s, drop, reflector)]);
  const depth = bed.map((b) => Math.max(0, s.level - b));
  const w = new WaterRef({ nx: s.nx, ny: s.ny, cell: s.cell, bed, depth, friction: s.friction, wetDepth: s.wetDepth });
  w.resetHighWater();
  const sp = splashFor(s, { mass, impact }, drop);
  w.splash(sp.cx, sp.cy, sp.volume, sp.radius);
  let peak = 0;
  const n = runSteps(s);
  for (let i = 0; i < n; i++) {
    w.step(s.dt);
    if (i % 25 === 0) for (const d of w.depth) peak = Math.max(peak, d);
  }
  // the valley: the highest wet ground within 10 cells of the axis at the head. Wall cells are
  // skipped: water piled against a wall puts its crest in the record, and that is not run-up (an
  // earlier version of this script counted it and overstated the funnel's gain)
  const axis = s.flags[s.flags.length - 1];
  let valley = -Infinity;
  for (let y = axis.y - 10; y <= axis.y + 10; y++)
    for (let x = s.targetShore.x0; x < s.nx; x++) if (!walls.has(y * s.nx + x)) valley = Math.max(valley, w.highWater[y * s.nx + x] - s.level);
  return { runUp: w.highestWetBed(s.targetShore) - s.level, valley, peak };
}
const t0 = Date.now();
console.log('| drop | mass | impact | reflector | funnel | run-up (m) | valley (m) | peak depth (m) |');
const drops = process.argv[2] ? JSON.parse(process.argv[2]) : [s.fixedDrop];
const combos = process.argv[3] ? JSON.parse(process.argv[3]) : [[s.mass.length - 1, s.impact.length - 1]];
const funnels = process.argv[4] ? JSON.parse(process.argv[4]) : [0, s.funnel.mouths.length];
const reflectors = process.argv[5] ? JSON.parse(process.argv[5]) : [0];
for (const drop of drops)
  for (const [m, i] of combos)
    for (const r of reflectors)
      for (const f of funnels) {
        const res = run(drop, m, i, r, f);
        console.log(`| ${drop} | ${s.mass[m]} | ${s.impact[i]} | ${r} | ${f} | ${res.runUp.toFixed(1)} | ${res.valley.toFixed(1)} | ${res.peak.toFixed(0)} |  ${((Date.now() - t0) / 1000).toFixed(0)} s`);
      }
