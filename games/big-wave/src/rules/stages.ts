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

export type StageKey = 'pond' | 'lake' | 'fjord';

export interface StageDef {
  id: StageKey;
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
  /**
   * With Aim, drops land inside this box (cells, inclusive); a click outside it moves the marker to
   * its edge. Keeps big drops out in the deep water, where the shape of the shore and the
   * reflector matter, instead of on the beach. Absent: the whole stage.
   */
  aimZone?: { x0: number; y0: number; x1: number; y1: number };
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
  /** The stage starts with Aim owned (every stage after the pond: ideas carry over). */
  aimOwned?: boolean;
  /**
   * The Reflector family: a parabolic wall with its focus on the drop point, opening toward the
   * centre of the target shore (the helper the spec describes, without free drawing yet).
   * focal: vertex to focus, cells; halfWidth per level, cells either side of the axis; height: wall
   * crest above the still water, m.
   */
  reflector?: { focal: number; halfWidth: number[]; height: number };
  /**
   * The Funnel family: two walls converging from a mouth out on the water to a throat at the
   * shoreline, then running on up the shore as a narrow channel, centred on the finish's row. Fixed
   * in place (they do not follow the drop). throat: [x, half-width, x where the channel ends], cells;
   * mouths: [x, half-width] per level; height: crest above the water or the ground under it, m.
   */
  funnel?: { throat: [number, number, number]; mouths: [number, number][]; height: number };
  /** Aim points the tuning sweep tries, cells: [from, to, step] along x and y (only allowed ones are kept). */
  aimGrid: { xs: [number, number, number]; ys: [number, number, number] };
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
  aimGrid: { xs: [64, 96, 8], ys: [18, 94, 8] },
  speeds: [
    { until: 0.6, x: 1 },
    { until: 2.2, x: 2 },
    { until: 5.6, x: 1 },
    { until: Infinity, x: 3 },
  ],
};

/**
 * The lake: 480 m square, 20 m deep, wooded banks, a beach on the east rising about 1 in 4 to a
 * boathouse at the head of a shallow bay. Aim is owned from the start; the new idea is the
 * reflector.
 */
export const LAKE: StageDef = {
  id: 'lake',
  nx: 160,
  ny: 160,
  cell: 3,
  level: 0,
  dt: 0.04,
  // the sweep's tallest mound reaches 65 m of water; CFL stays at 0.5 up to 71 m
  guardDepth: 70,
  friction: 0.02,
  wetDepth: 0.06,
  runSeconds: 44,
  seed: 2,
  fixedDrop: [40, 80],
  aimMinDepth: 8,
  // the buoy line: drops stay 14 cells (42 m) or more off the foot of the beach
  aimZone: { x0: 2, y0: 2, x1: 86, y1: 157 },
  targetShore: { x0: 100, y0: 24, x1: 159, y1: 135 },
  flags: [
    { id: 'flag1', x: 130, y: 40 },
    { id: 'flag2', x: 134, y: 118 },
    { id: 'post', x: 143, y: 80 },
  ],
  mass: [4000, 8000, 16000, 32000, 64000],
  impact: [8, 6.5, 5],
  displayStep: 0.1,
  beachStep: 45 / 59,
  aimGrid: { xs: [56, 86, 10], ys: [32, 128, 16] },
  speeds: [
    { until: 4, x: 1 },
    { until: 14, x: 2.5 },
    { until: 32, x: 1.5 },
    { until: Infinity, x: 4 },
  ],
  aimOwned: true,
  reflector: { focal: 5, halfWidth: [8, 13, 18], height: 10 },
};

/**
 * The fjord: 5.1 km by 1.9 km of 20 m cells, 150 m deep, closed at the west by the mountains. It
 * narrows toward its head (east), where a delta front climbs to a valley rising to the tree line.
 * The run-up counts on a strip 5 cells wide along the valley's axis, where the flags and the
 * finish stand: splash up the valley's steep sides is not progress toward the trees, and the
 * funnel's walls run either side of the strip, never in it.
 */
export const FJORD: StageDef = {
  id: 'fjord',
  nx: 256,
  ny: 96,
  cell: 20,
  level: 0,
  dt: 0.08,
  // CFL 0.5 holds up to 796 m of water at dt 80 ms
  guardDepth: 790,
  friction: 0.02,
  wetDepth: 0.4,
  runSeconds: 130,
  seed: 3,
  fixedDrop: [60, 48],
  aimMinDepth: 100,
  aimZone: { x0: 2, y0: 2, x1: 150, y1: 93 },
  targetShore: { x0: 196, y0: 46, x1: 255, y1: 50 },
  flags: [
    { id: 'flag1', x: 211, y: 48 },
    { id: 'flag2', x: 219, y: 48 },
    { id: 'post', x: 227, y: 48 },
  ],
  mass: [2e6, 4e6, 8e6, 16e6, 32e6],
  impact: [8, 6.5, 5],
  displayStep: 1,
  beachStep: 5.5,
  aimGrid: { xs: [62, 150, 22], ys: [33, 63, 15] },
  // the splash at x1, the 3 km crossing fast, the run-up at the head slower, the tail fast: about 38 s a run
  speeds: [
    { until: 8, x: 1 },
    { until: 65, x: 5 },
    { until: 105, x: 2.5 },
    { until: Infinity, x: 8 },
  ],
  aimOwned: true,
  reflector: { focal: 5, halfWidth: [8, 13, 18], height: 120 },
  // walls 200 m high: lower ones are overtopped by the biggest falls and do nothing (measured)
  funnel: { throat: [200, 3, 240], mouths: [[190, 9], [178, 15], [166, 21]], height: 200 },
};

export const STAGES = { pond: POND, lake: LAKE, fjord: FJORD } as const;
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

/** The lake's terrain: see LAKE. */
export function lakeBed(s: StageDef = LAKE): Float64Array {
  const { nx, ny } = s;
  const noise = valueNoise(nx, ny, 10, s.seed);
  const bed = new Float64Array(nx * ny);
  const bayY = 80;
  for (let y = 0; y < ny; y++)
    for (let x = 0; x < nx; x++) {
      const n = noise[y * nx + x]!;
      let b = -20 + 1.2 * n;
      // wooded banks west, north and south: up to +18 m within about 40 m of the edge
      const edge = Math.min(x, y, ny - 1 - y);
      b = Math.max(b, 18 - 38 * smooth(1, 14, edge) + 1.5 * n);
      // the beach, east: -20 m at x = 100 up to +25 m at the east edge
      const beach = -20 + (45 * (x - 100)) / 59;
      // a shallow bay toward the boathouse: half-width 22 cells narrowing to 8, floor a little lower
      const half = 22 - (14 * Math.min(1, Math.max(0, x - 100))) / 45;
      const inBay = 1 - smooth(half - 4, half + 4, Math.abs(y - bayY));
      const bayFloor = -20 + (34 * Math.max(0, x - 100)) / 48;
      const shore = inBay * Math.min(beach, bayFloor) + (1 - inBay) * beach;
      if (x > 94) b = Math.max(b, Math.max(-20 + 1.2 * n, shore + 0.4 * n));
      // a rocky islet north of the line from the middle to the bay
      const di = Math.hypot(x - 70, (y - 52) * 1.2);
      b = Math.max(b, 6 - 30 * smooth(2, 9, di));
      bed[y * nx + x] = b;
    }
  return bed;
}

/** The fjord's terrain: see FJORD. */
export function fjordBed(s: StageDef = FJORD): Float64Array {
  const { nx, ny } = s;
  const noise = valueNoise(nx, ny, 9, s.seed);
  const bed = new Float64Array(nx * ny);
  const axis = 48;
  for (let y = 0; y < ny; y++)
    for (let x = 0; x < nx; x++) {
      const n = noise[y * nx + x]!;
      // the fjord's half-width: 28 cells for most of its length, 20 at the head; the valley a broad delta, 20 narrowing to 14
      const half = x < 140 ? 28 : x < 186 ? 28 - (8 * (x - 140)) / 46 : 20 - (6 * Math.min(1, (x - 186) / 69));
      const d = Math.abs(y - axis);
      // the floor: 150 m deep; at the head a delta front climbs to the shore at x = 200, then the valley rises 300 m over 1 km
      const floor = x < 186 ? -150 + 8 * n : x < 200 ? -150 + (150 * (x - 186)) / 14 + 4 * n : (300 * (x - 200)) / 55 + 3 * n;
      // the mountains: walls rising 600 m within 3 cells of the fjord's edge; the west end closed the same way
      const side = smooth(half - 1, half + 3, d);
      const west = 1 - smooth(2, 6, x);
      const wall = 600 + 40 * n;
      let b = floor + (wall - floor) * Math.max(side, west);
      // a rock spur from the north wall partway along (something for the reflector to work around)
      const ds = Math.hypot(x - 100, (y - 22) * 1.5);
      b = Math.max(b, 80 - 260 * smooth(2, 8, ds));
      bed[y * nx + x] = b;
    }
  return bed;
}

export function stageBed(s: StageDef): Float64Array {
  switch (s.id) {
    case 'pond':
      return pondBed(s);
    case 'lake':
      return lakeBed(s);
    case 'fjord':
      return fjordBed(s);
  }
}
