/* Stage definitions: grid, cell, time step, terrain, flags and finish line. Pure data and
   functions: no DOM, no three.js, no clock. The tuning sweep (spikes/water-big-wave/sweep.mjs)
   imports this file, so the game and the sweep build exactly the same pond.

   Coordinates are cells (x along nx, y along ny), as everywhere in @short/water. Heights are
   metres relative to the still water level. */
import { makeRng } from '@short/kit';

export interface Flag {
  id: string;
  /** Cell the flag stands on. Its height is the bed there. */
  x: number;
  y: number;
}

export interface StageDef {
  id: 'pond';
  nx: number;
  ny: number;
  /** Cell size, m. */
  cell: number;
  /** Still water level, m. */
  level: number;
  /** Fixed solver step, s: CFL 0.5 or lower at the deepest water the stage can reach (the biggest, tightest mound). */
  dt: number;
  /** The depth dt was sized for; WaterSim's guard trips above it. */
  guardDepth: number;
  friction: number;
  /** Depth that counts as wet for the run-up and the flags, m. */
  wetDepth: number;
  /** Simulated seconds from impact to the end of a run. Long enough for the wave to reach the shore and fall back. */
  runSeconds: number;
  seed: number;
  /** Where the drop lands before Aim is bought. */
  fixedDrop: [number, number];
  /** With Aim, a drop may land where the still water is at least this deep, m. */
  aimMinDepth: number;
  /** Cells that count for the run-up: the target shore, inclusive bounds. */
  targetShore: { x0: number; y0: number; x1: number; y1: number };
  /** Flags in the order they pay. The last one is the finish post. */
  flags: Flag[];
  /** Splash volume per Mass level, m^3. */
  mass: number[];
  /** Mound radius per Impact level, cells. Never under 2. */
  impact: number[];
  /** Run-up shown to the player is rounded to this, m. */
  displayStep: number;
  /** Bed height step per cell on the target shore, m: flags compare with half of it as margin. */
  beachStep: number;
  /** Playback speed by simulated seconds since impact: watch the splash, hurry across, watch the beach, hurry the tail. */
  speeds: { until: number; x: number }[];
}

export const POND: StageDef = {
  id: 'pond',
  nx: 160,
  ny: 112,
  cell: 0.1,
  level: 0,
  dt: 0.006,
  guardDepth: 3.4,
  friction: 0.02,
  wetDepth: 0.002,
  runSeconds: 8,
  seed: 1,
  fixedDrop: [30, 36],
  aimMinDepth: 0.3,
  targetShore: { x0: 96, y0: 14, x1: 159, y1: 97 },
  flags: [
    { id: 'flag1', x: 118, y: 30 },
    { id: 'flag2', x: 122, y: 92 },
    { id: 'post', x: 148, y: 74 },
  ],
  mass: [0.25, 0.5, 1.0, 2.0],
  impact: [6, 4.5, 3.5],
  displayStep: 0.01,
  beachStep: 1.6 / 60,
  speeds: [
    { until: 0.6, x: 1 },
    { until: 2.2, x: 2 },
    { until: 5.6, x: 1 },
    { until: Infinity, x: 3 },
  ],
};

export const STAGES = { pond: POND } as const;
export type StageId = keyof typeof STAGES;

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Smooth value noise in [-1, 1]: a seeded coarse grid, bilinearly interpolated. */
function valueNoise(nx: number, ny: number, spacing: number, seed: number): Float64Array {
  const rng = makeRng(seed);
  const gx = Math.ceil(nx / spacing) + 2;
  const gy = Math.ceil(ny / spacing) + 2;
  const g = Array.from({ length: gx * gy }, () => rng.u() * 2 - 1);
  const out = new Float64Array(nx * ny);
  for (let y = 0; y < ny; y++)
    for (let x = 0; x < nx; x++) {
      const fx = x / spacing;
      const fy = y / spacing;
      const ix = Math.floor(fx);
      const iy = Math.floor(fy);
      const tx = smooth(0, 1, fx - ix);
      const ty = smooth(0, 1, fy - iy);
      const a = g[iy * gx + ix]!;
      const b = g[iy * gx + ix + 1]!;
      const c = g[(iy + 1) * gx + ix]!;
      const d = g[(iy + 1) * gx + ix + 1]!;
      out[y * nx + x] = a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
    }
  return out;
}

/**
 * The pond: 16 m by 11.2 m, 0.5 m deep. A grassy bank on three sides, a sand beach on the east
 * (the target shore) rising at about 1 in 4, cut by a cove that narrows toward its head, where the
 * finish post stands. A small island sits between the fixed drop point and the cove.
 */
export function pondBed(s: StageDef = POND): Float64Array {
  const { nx, ny } = s;
  const noise = valueNoise(nx, ny, 12, s.seed);
  const bed = new Float64Array(nx * ny);
  const coveY = 74;
  for (let y = 0; y < ny; y++)
    for (let x = 0; x < nx; x++) {
      let b = -0.5 + 0.035 * noise[y * nx + x]!;
      // banks on the west, south and north: up to +0.55 within about a metre of the edge
      const edge = Math.min(x, y, ny - 1 - y);
      b = Math.max(b, 0.55 - 1.05 * smooth(2, 13, edge));
      // the beach, east
      const beach = -0.5 + (1.6 * (x - 96)) / 60;
      // the cove: a channel whose half-width narrows from 15 cells to 3, with a gentler floor
      const half = 15 - (12 * Math.min(1, Math.max(0, x - 96))) / 54;
      const inCove = 1 - smooth(half - 2, half + 2, Math.abs(y - coveY));
      const coveFloor = -0.5 + (0.9 * Math.max(0, x - 96)) / 52;
      const shore = inCove * Math.min(beach, coveFloor) + (1 - inCove) * beach;
      if (x > 90) b = Math.max(b, Math.max(-0.5 + 0.035 * noise[y * nx + x]!, shore));
      // the island
      const di = Math.hypot(x - 66, (y - 60) * 1.25);
      b = Math.max(b, 0.22 - 0.9 * smooth(3, 11, di));
      bed[y * nx + x] = b;
    }
  return bed;
}

export function stageBed(s: StageDef): Float64Array {
  switch (s.id) {
    case 'pond':
      return pondBed(s);
  }
}
