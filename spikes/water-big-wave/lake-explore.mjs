#!/usr/bin/env node
/* Exploration for the lake (stage 2), not a check: how much run-up do a parabolic reflector and the
   drop's distance from the beach give on a 160 x 160 lake of 3 m cells, 20 m deep? Prints a table.
   Usage: node spikes/water-big-wave/lake-explore.mjs ['[[x,y],...]' '[[mass,impact],...]'] */
import { runnerImport } from 'vite';

const root = new URL('../../', import.meta.url).pathname;
const imp = async (p) => (await runnerImport(root + p, { root, configFile: false, logLevel: 'error' })).module;
const { WaterRef } = await imp('water/src/index.ts');
const { LAKE, stageBed } = await imp('games/big-wave/src/rules/stages.ts');
const { reflectorBed, splashFor, runSteps } = await imp('games/big-wave/src/sim/setup.ts');

const s = LAKE;
const base = stageBed(s);
function run(drop, mass, impact, reflector) {
  const bed = reflectorBed(s, base, drop, reflector);
  const depth = bed.map((b) => Math.max(0, s.level - b));
  const w = new WaterRef({ nx: s.nx, ny: s.ny, cell: s.cell, bed, depth, friction: s.friction, wetDepth: s.wetDepth });
  w.resetHighWater();
  const sp = splashFor(s, { mass, impact }, drop);
  w.splash(sp.cx, sp.cy, sp.volume, sp.radius);
  let peak = 0;
  const n = runSteps(s);
  for (let i = 0; i < n; i++) {
    w.step(s.dt);
    if (i % 50 === 0) for (const d of w.depth) peak = Math.max(peak, d);
  }
  // how far up the bay the water got: the highest wet bed in the bay head
  const bay = w.highestWetBed({ x0: 130, y0: 72, x1: 159, y1: 88 }) - s.level;
  return { runUp: w.highestWetBed(s.targetShore) - s.level, bay, peak };
}
const t0 = Date.now();
console.log('| drop | mass | impact | reflector | run-up (m) | bay head (m) | peak depth (m) |');
const drops = process.argv[2] ? JSON.parse(process.argv[2]) : [[30, 80], [55, 80], [80, 80], [55, 40]];
const combos = process.argv[3] ? JSON.parse(process.argv[3]) : [[0, 0], [s.mass.length - 1, s.impact.length - 1]];
for (const drop of drops)
  for (const [m, i] of combos)
    for (const r of [0, 1, 2, 3]) {
      const res = run(drop, m, i, r);
      console.log(`| ${drop} | ${s.mass[m]} | ${s.impact[i]} | ${r ? s.reflector.halfWidth[r - 1] : '-'} | ${res.runUp.toFixed(2)} | ${res.bay.toFixed(2)} | ${res.peak.toFixed(1)} |  ${((Date.now() - t0) / 1000).toFixed(0)} s`);
    }
