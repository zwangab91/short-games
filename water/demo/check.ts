/* The browser half of docs/water-core.md section 7: tests 3, 4 and 5 on WaterSim, against
   WaterRef run in the same page. test/smoke.cjs calls these and asserts on what they return. */
import * as THREE from 'three';
import { WaterRef, WaterSim } from '../src/index';
import { allScenes, type Scene } from '../src/scenes';

const renderer = new THREE.WebGLRenderer({ canvas: document.querySelector<HTMLCanvasElement>('#c')! });

function depthOf(state: Float32Array): Float64Array {
  const d = new Float64Array(state.length / 4);
  for (let i = 0; i < d.length; i++) d[i] = state[4 * i]!;
  return d;
}
const sum = (a: ArrayLike<number>) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i]!;
  return s;
};

function makeSim(s: Scene, extra: Partial<ConstructorParameters<typeof WaterSim>[1]> = {}): WaterSim {
  const sim = new WaterSim(renderer, { nx: s.nx, ny: s.ny, cell: s.cell, dt: s.dt, friction: s.friction, ...extra });
  sim.setBed(Float32Array.from(s.bed));
  return sim;
}

/** Test 3: GPU against CPU on one scene. `gpuSplash` adds the splash on the GPU instead of uploading the CPU's mound. */
function compare(name: string, gpuSplash: boolean) {
  const s = allScenes.map((f) => f()).find((x) => x.name === name)!;
  const ref = s.makeRef();
  for (let i = 0; i < s.steps; i++) ref.step(s.dt);
  const sim = makeSim(s);
  if (gpuSplash && s.splash) {
    sim.setDepth(Float32Array.from(s.depth));
    sim.splash(...s.splash);
  } else {
    const start = s.makeRef();
    sim.setDepth(Float32Array.from(start.depth));
  }
  const t0 = performance.now();
  sim.step(s.steps);
  const state = sim.readState();
  const ms = (performance.now() - t0) / s.steps;
  const d = depthOf(state);
  let maxDiff = 0;
  let maxAt = -1;
  let min = Infinity;
  let gmax = 0;
  let rmax = 0;
  for (let i = 0; i < d.length; i++) {
    const e = Math.abs(d[i]! - ref.depth[i]!);
    if (e > maxDiff) {
      maxDiff = e;
      maxAt = i;
    }
    min = Math.min(min, d[i]!);
    gmax = Math.max(gmax, d[i]!);
    rmax = Math.max(rmax, ref.depth[i]!);
  }
  const probes = s.probes.map(([x, y]) => ({ cell: `${x},${y}`, gpu: d[y * s.nx + x]!, ref: ref.depth[y * s.nx + x]! }));
  sim.dispose();
  return {
    name, gpuSplash, steps: s.steps,
    depthSum: { gpu: sum(d), ref: sum(ref.depth) },
    depthMax: { gpu: gmax, ref: rmax },
    probes, maxCellDiff: maxDiff, maxCellAt: maxAt, minDepth: min, msPerStep: ms,
  };
}

/** Test 4 on the GPU: splash volume, source rate, bed edits. Volumes from full readbacks summed in 64 bits. */
function volumes() {
  const s = allScenes.map((f) => f()).find((x) => x.name === 'beach')!;
  const sim = makeSim(s);
  sim.setDepth(Float32Array.from(s.depth));
  const L2 = s.cell * s.cell;
  const vol = () => sum(depthOf(sim.readState())) * L2;
  const v0 = vol();
  sim.splash(12.3, 7.6, 1234.5, 2.5);
  const v1 = vol();
  const splashAdded = v1 - v0;
  sim.step(40);
  const v2 = vol();
  sim.setSource('pump', 10, 8, 3, 25);
  sim.step(200);
  sim.clearSource('pump');
  const v3 = vol();
  const sourceAdded = v3 - v2;
  sim.step(20);
  const v4 = vol();
  sim.editBed({ kind: 'segment', x0: 4, y0: 2, x1: 20, y1: 14, radius: 1.5 }, 3.0);
  sim.editBed({ kind: 'disc', x0: 30, y0: 8, radius: 4 }, -2.0);
  const v5 = vol();
  sim.step(300);
  const v6 = vol();
  // the CPU twin with the same edits, to check both edit the same cells
  const ref = new WaterRef({ nx: s.nx, ny: s.ny, cell: s.cell, bed: s.bed, depth: s.depth });
  ref.editBed({ kind: 'segment', x0: 4, y0: 2, x1: 20, y1: 14, radius: 1.5 }, 3.0);
  ref.editBed({ kind: 'disc', x0: 30, y0: 8, radius: 4 }, -2.0);
  const gpuBed = sim.getBed();
  let bedDiff = 0;
  for (let i = 0; i < gpuBed.length; i++) bedDiff = Math.max(bedDiff, Math.abs(gpuBed[i]! - ref.bed[i]!));
  // a drain on dry ground removes nothing and leaves no negative depth
  sim.setSource('drain', s.nx - 3, 8, 2, -50);
  sim.step(20);
  const d = depthOf(sim.readState());
  const v7 = sum(d) * L2;
  sim.dispose();
  return {
    splash: { asked: 1234.5, added: splashAdded },
    source: { asked: 25 * 200 * s.dt, added: sourceAdded },
    afterClear: { before: v3, after: v4 },
    editBed: { before: v4, rightAfter: v5, after300Steps: v6, bedDiff },
    drain: { before: v6, after: v7, minDepth: Math.min(...d) },
  };
}

/** Test 5: stats().highestWetBed against a CPU scan of full readbacks taken every step. Also probe() and stats() against readbacks. */
async function highWater() {
  const s = allScenes.map((f) => f()).find((x) => x.name === 'beach')!;
  const sim = makeSim(s);
  sim.setDepth(Float32Array.from(s.depth));
  sim.resetHighWater();
  sim.splash(...s.splash!);
  const bed = sim.getBed();
  let scan = -Infinity;
  const scanNow = () => {
    const d = depthOf(sim.readState());
    for (let i = 0; i < d.length; i++) if (d[i]! > sim.wetDepth) scan = Math.max(scan, bed[i]!);
  };
  scanNow();
  for (let i = 0; i < s.steps; i++) {
    sim.step(1);
    scanNow();
  }
  const region = { x0: 30, y0: 0, x1: s.nx - 1, y1: s.ny - 1 };
  const st = await sim.stats();
  const stRegion = await sim.stats(region);
  const state = sim.readState();
  const d = depthOf(state);
  let regionVol = 0;
  let regionMax = 0;
  for (let y = region.y0; y <= region.y1; y++)
    for (let x = region.x0; x <= region.x1; x++) {
      regionVol += d[y * s.nx + x]!;
      regionMax = Math.max(regionMax, d[y * s.nx + x]!);
    }
  let step = 0;
  for (let y = 0; y < s.ny; y++)
    for (let x = 0; x < s.nx; x++) {
      const i = y * s.nx + x;
      if (x < s.nx - 1) step = Math.max(step, Math.abs(bed[i + 1]! - bed[i]!));
      if (y < s.ny - 1) step = Math.max(step, Math.abs(bed[i + s.nx]! - bed[i]!));
    }
  const cells: [number, number][] = [[10, 8], [40, 8], [0, 0], [63, 15]];
  const probed = Array.from(await sim.probe(cells));
  const direct = cells.map(([x, y]) => d[y * s.nx + x]!);
  // the CPU twin's own record for the same scene
  const ref = s.makeRef();
  ref.resetHighWater();
  for (let i = 0; i < s.steps; i++) ref.step(s.dt);
  sim.dispose();
  return {
    stats: st, statsRegion: stRegion, scan, heightStep: step, refHighest: ref.highestWetBed(),
    volume: sum(d) * s.cell * s.cell, maxDepth: Math.max(...d), regionVolume: regionVol * s.cell * s.cell, regionMax,
    probed, direct,
  };
}

/** Step time on a flat 2 m deep basin of n x n cells. Software rendering in a container: not a performance number. */
function timing(n: number, steps = 40) {
  const sim = new WaterSim(renderer, { nx: n, ny: n, cell: 1, dt: 0.05 });
  sim.setBed(new Float32Array(n * n));
  sim.fillToLevel(2);
  sim.splash(n / 2, n / 2, 50, 3);
  sim.step(2);
  sim.statsNow();
  const t0 = performance.now();
  sim.step(steps);
  sim.statsNow();
  const ms = (performance.now() - t0) / steps;
  sim.dispose();
  return { n, msPerStep: ms };
}

/** The depth guard trips when the water is deeper than dt was sized for. */
async function guard() {
  const sim = new WaterSim(renderer, { nx: 32, ny: 32, cell: 1, dt: 0.02, guardDepth: 2 });
  sim.setBed(new Float32Array(32 * 32));
  sim.fillToLevel(1);
  const before = sim.substeps;
  sim.splash(16, 16, 200, 2);
  sim.step(Math.round(0.5 / 0.02));
  await new Promise((r) => setTimeout(r, 200));
  const after = sim.substeps;
  sim.dispose();
  return { before, after };
}

const gl = renderer.getContext();
(window as unknown as { __check: unknown }).__check = {
  supported: WaterSim.supported(renderer),
  renderer: gl.getParameter(gl.RENDERER) as string,
  scenes: allScenes.map((f) => f().name),
  compare,
  volumes,
  highWater,
  timing,
  guard,
};
