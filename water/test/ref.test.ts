/* Tests 1, 2, 4 and 6 of docs/water-core.md section 7, on the CPU twin. Tests 3, 4 and 5 for the
   GPU solver run in a browser: water/test/smoke.cjs. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { WaterRef } from '../src/ref';
import { cellsInShape } from '../src/shapes';
import { islands32, damBreak, beach } from '../src/scenes';

const reference = JSON.parse(readFileSync(new URL('../../spikes/water-ref/water_ref.json', import.meta.url), 'utf8')) as {
  scenes: { islands32: { nx: number; ny: number; dt: number; steps: number; depth_sum: number; depth_max: number; probes: Record<string, number> } };
};

const rel = (a: number, b: number) => Math.abs(a - b) / Math.max(Math.abs(b), 1e-300);

describe('WaterRef against water_ref.py', () => {
  it('test 1: reproduces scene islands32 (depth sum, depth max, five probes) to a relative 1e-9', () => {
    const want = reference.scenes.islands32;
    const s = islands32();
    expect([s.nx, s.ny, s.dt, s.steps]).toEqual([want.nx, want.ny, want.dt, want.steps]);
    const w = s.makeRef();
    for (let i = 0; i < s.steps; i++) w.step(s.dt);
    let sum = 0;
    let max = 0;
    for (const v of w.depth) {
      sum += v;
      max = Math.max(max, v);
    }
    expect(rel(sum, want.depth_sum)).toBeLessThan(1e-9);
    expect(rel(max, want.depth_max)).toBeLessThan(1e-9);
    for (const [key, v] of Object.entries(want.probes)) {
      const [x, y] = key.split(',').map(Number) as [number, number];
      const got = w.depth[y * s.nx + x]!;
      // One probe is a denormal (about 1e-39, a cell that is dry in all but name): compare it absolutely.
      if (Math.abs(v) < 1e-30) expect(Math.abs(got - v)).toBeLessThan(1e-30);
      else expect(rel(got, v), `probe ${key}: ${got} vs ${v}`).toBeLessThan(1e-9);
    }
  });
});

describe('WaterRef invariants', () => {
  it('test 2: conserves volume to 1e-12 relative over 2,000 steps on a scene with dry land', () => {
    const nx = 64;
    const ny = 48;
    const bed = new Float64Array(nx * ny);
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) bed[y * nx + x] = 2.0 * Math.sin(x / 9.0) * Math.cos(y / 7.0) + 3.0 + 0.3 * Math.sin(x * 1.7 + y * 2.3);
    const depth = bed.map((b) => Math.max(0, 4.0 - b));
    const w = new WaterRef({ nx, ny, cell: 1, bed, depth });
    const dry = w.depth.filter((d) => d === 0).length;
    w.splash(30, 20, 800.0, 3.0);
    expect(dry).toBeGreaterThan(nx * ny * 0.1);
    const v0 = w.volume();
    const dt = w.maxDt(0.5) * 0.6;
    let minDepth = Infinity;
    for (let i = 0; i < 2000; i++) {
      w.step(dt);
      if (i % 100 === 0) for (const d of w.depth) minDepth = Math.min(minDepth, d);
    }
    expect(rel(w.volume(), v0)).toBeLessThan(1e-12);
    expect(minDepth).toBeGreaterThanOrEqual(0);
  });

  it('test 4: splash adds exactly the stated volume', () => {
    const s = beach();
    const w = s.makeRef();
    const v0 = w.volume();
    w.splash(12.3, 7.6, 1234.5, 2.5);
    expect(rel(w.volume() - v0, 1234.5)).toBeLessThan(1e-12);
  });

  it('test 4: setSource adds rate x time within 1%, a drain never makes depth negative', () => {
    const s = beach();
    const w = s.makeRef();
    const v0 = w.volume();
    w.setSource('pump', 10, 8, 3, 25);
    for (let i = 0; i < 200; i++) w.step(s.dt);
    expect(rel(w.volume() - v0, 25 * 200 * s.dt)).toBeLessThan(0.01);
    w.clearSource('pump');
    const v1 = w.volume();
    for (let i = 0; i < 50; i++) w.step(s.dt);
    expect(rel(w.volume(), v1)).toBeLessThan(1e-12);
    // a drain on the dry beach removes nothing and leaves no negative depth
    w.setSource('drain', s.nx - 3, 8, 2, -50);
    const v2 = w.volume();
    for (let i = 0; i < 20; i++) w.step(s.dt);
    expect(Math.min(...w.depth)).toBeGreaterThanOrEqual(0);
    expect(w.volume()).toBeLessThanOrEqual(v2 + 1e-9);
  });

  it('test 4: editBed changes the volume of water by nothing', () => {
    const s = beach();
    const w = s.makeRef();
    w.splash(10, 8, 300, 2);
    for (let i = 0; i < 50; i++) w.step(s.dt);
    const v0 = w.volume();
    w.editBed({ kind: 'segment', x0: 4, y0: 2, x1: 20, y1: 14, radius: 1.5 }, 3.0);
    w.editBed({ kind: 'disc', x0: 30, y0: 8, radius: 4 }, -2.0);
    expect(w.volume()).toBe(v0);
    for (let i = 0; i < 300; i++) w.step(s.dt);
    expect(rel(w.volume(), v0)).toBeLessThan(1e-12);
  });

  it('shapes cover the cells within the radius, and at least one', () => {
    expect(cellsInShape(10, 10, { kind: 'disc', x0: 5, y0: 5, radius: 1 }).sort((a, b) => a - b)).toEqual([45, 54, 55, 56, 65]);
    expect(cellsInShape(10, 10, { kind: 'disc', x0: 5.2, y0: 5.4, radius: 0.1 })).toEqual([55]);
    expect(cellsInShape(10, 10, { kind: 'segment', x0: 1, y0: 1, x1: 8, y1: 1, radius: 0 }).length).toBe(8);
    expect(cellsInShape(10, 10, { kind: 'disc', x0: -50, y0: 5, radius: 2 })).toEqual([]);
  });

  it('the high-water record holds the highest bed that got wet', () => {
    const s = beach();
    const w = s.makeRef();
    const still = w.highestWetBed();
    w.splash(8, 8, 900, 2.5);
    let top = still;
    for (let i = 0; i < 600; i++) {
      w.step(s.dt);
      for (let c = 0; c < w.depth.length; c++) if (w.depth[c]! > w.wetDepth) top = Math.max(top, w.bed[c]!);
    }
    expect(w.highestWetBed()).toBe(top);
    expect(top).toBeGreaterThan(still);
    w.resetHighWater();
    expect(w.highestWetBed()).toBeLessThan(top);
  });
});

describe('scale (docs/water-core.md section 3)', () => {
  it('test 6: twice the cell size, volumes x8, time x sqrt(2), friction x 1/sqrt(2) gives depths x2 within 1%', () => {
    const run = (s: number) => {
      const nx = 80;
      const ny = 24;
      const bed = new Float64Array(nx * ny);
      for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) bed[y * nx + x] = s * Math.max(0, (x - 40) / 30) * 6 + s * 0.4 * Math.sin(y / 3);
      const depth = bed.map((b) => Math.max(0, s * 3.0 - b));
      const w = new WaterRef({ nx, ny, cell: 2 * s, bed, depth, friction: 0.05 / Math.sqrt(s) });
      w.splash(15, 12, 400 * s ** 3, 2.5);
      const dt = 0.05 * Math.sqrt(s);
      for (let i = 0; i < 600; i++) w.step(dt);
      return w;
    };
    const a = run(1);
    const b = run(2);
    let worst = 0;
    let peak = 0;
    for (let i = 0; i < a.depth.length; i++) peak = Math.max(peak, a.depth[i]!);
    for (let i = 0; i < a.depth.length; i++) {
      const err = Math.abs(b.depth[i]! - 2 * a.depth[i]!) / (2 * peak);
      worst = Math.max(worst, err);
    }
    expect(worst).toBeLessThan(0.01);
    expect(rel(b.volume(), 8 * a.volume())).toBeLessThan(0.01);
  });
});

describe('the extra scenes for the GPU comparison', () => {
  it('dam break and beach are well formed and stay non-negative', () => {
    for (const s of [damBreak(), beach()]) {
      const w = s.makeRef();
      const v0 = w.volume();
      for (let i = 0; i < s.steps; i++) w.step(s.dt);
      expect(Math.min(...w.depth)).toBeGreaterThanOrEqual(0);
      expect(rel(w.volume(), v0)).toBeLessThan(1e-12);
      expect(s.dt).toBeLessThanOrEqual(w.maxDt(0.5) * 2);
    }
  });
});
