// Exploration only: run-up map over drop points for one mass/impact. Not part of the checks.
import { runnerImport } from 'vite';
const root = new URL('../../', import.meta.url).pathname;
const imp = async (p) => (await runnerImport(root + p, { root, configFile: false, logLevel: 'error' })).module;
const { WaterRef } = await imp('water/src/index.ts');
const { POND, pondBed } = await imp('games/big-wave/src/rules/stages.ts');
const s = POND; const bed = pondBed(s);
const mi = Number(process.argv[2] ?? 3), ii = Number(process.argv[3] ?? 2), step = Number(process.argv[4] ?? 12);
function run(cx, cy, vol, rad) {
  const depth = bed.map((b) => Math.max(0, s.level - b));
  const w = new WaterRef({ nx: s.nx, ny: s.ny, cell: s.cell, bed, depth, friction: s.friction, wetDepth: s.wetDepth });
  w.resetHighWater();
  w.splash(cx, cy, vol, rad);
  const n = Math.round(s.runSeconds / s.dt);
  let dmax = 0;
  for (let i = 0; i < n; i++) { w.step(s.dt); if (i < 50) for (const d of w.depth) dmax = Math.max(dmax, d); }
  const r = w.highestWetBed(s.targetShore) - s.level;
  const flags = s.flags.map((f) => w.highestWetBed({ x0: f.x - 1, y0: f.y - 1, x1: f.x + 1, y1: f.y + 1 }) >= bed[f.y * s.nx + f.x] - 0.01);
  return { r, flags, dmax };
}
console.log('flag heights', s.flags.map((f) => bed[f.y * s.nx + f.x].toFixed(3)).join(' '));
const t0 = Date.now();
const fixed = run(...s.fixedDrop, s.mass[mi], s.impact[ii]);
console.log('fixed', fixed.r.toFixed(3), fixed.flags.join(','), 'dmax', fixed.dmax.toFixed(2), (Date.now() - t0) + ' ms');
const rows = [];
for (let y = s.ny - 1 - (s.ny - 1) % step; y >= 0; y -= step) {
  let line = String(y).padStart(4) + ' ';
  for (let x = 0; x < s.nx; x += step) {
    if (s.level - bed[y * s.nx + x] < s.aimMinDepth) { line += '   .  '; continue; }
    const o = run(x, y, s.mass[mi], s.impact[ii]);
    line += (o.r * 100).toFixed(0).padStart(4) + (o.flags[2] ? 'P' : o.flags[1] ? '2' : o.flags[0] ? '1' : ' ') + ' ';
  }
  rows.push(line); console.log(line);
}
console.log('     ' + Array.from({ length: Math.ceil(s.nx / step) }, (_, i) => String(i * step).padStart(5) + ' ').join(''));
