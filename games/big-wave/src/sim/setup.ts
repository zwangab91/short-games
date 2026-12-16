/* Turns a stage and the player's owned upgrades into solver inputs. Pure: shared by the game
   (WaterSim), the tuning sweep (WaterRef in Node) and the tests, so all three run the same water. */
import { hash32 } from '@short/kit';
import { cellsInShape } from '@short/water';
import { stageBed, type Flag, type StageDef } from '../rules/stages';
import { cellsOf, type Drawn, type WallFamily } from './walls';

export interface Levels {
  /** Index into stage.mass. */
  mass: number;
  /** Index into stage.impact. */
  impact: number;
}

export interface Splash {
  cx: number;
  cy: number;
  volume: number;
  radius: number;
}

/** The splash a drop makes: the volume of the owned Mass level, as a mound of the owned Impact radius, at the drop point. */
export function splashFor(s: StageDef, levels: Levels, drop: readonly [number, number]): Splash {
  const volume = s.mass[Math.min(levels.mass, s.mass.length - 1)]!;
  const radius = Math.max(2, s.impact[Math.min(levels.impact, s.impact.length - 1)]!);
  return { cx: drop[0], cy: drop[1], volume, radius };
}

/** Solver steps from impact to the end of a run. */
export function runSteps(s: StageDef): number {
  return Math.round(s.runSeconds / s.dt);
}

/** The cells read to decide whether a flag got wet: the flag's own cell and its eight neighbours. */
export function flagRegion(_s: StageDef, f: Flag): { x0: number; y0: number; x1: number; y1: number } {
  return { x0: f.x - 1, y0: f.y - 1, x1: f.x + 1, y1: f.y + 1 };
}

/** The bed height a flag stands at, m above the still water. */
export function flagHeight(s: StageDef, bed: ArrayLike<number>, f: Flag): number {
  return bed[f.y * s.nx + f.x]! - s.level;
}

/** With Aim, can a drop land here? It must be inside the grid, in water at least aimMinDepth deep, and not on the target shore. */
export function aimAllowed(s: StageDef, bed: ArrayLike<number>, x: number, y: number): boolean {
  const i = Math.round(x);
  const j = Math.round(y);
  if (i < 2 || j < 2 || i > s.nx - 3 || j > s.ny - 3) return false;
  const z = s.aimZone;
  if (z && (x < z.x0 || y < z.y0 || x > z.x1 || y > z.y1)) return false;
  return s.level - bed[j * s.nx + i]! >= s.aimMinDepth;
}

/** An aim point moved into the stage's aim zone (and off the edge of the grid). */
export function clampAim(s: StageDef, x: number, y: number): [number, number] {
  const z = s.aimZone ?? { x0: 2, y0: 2, x1: s.nx - 3, y1: s.ny - 3 };
  const cl = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  return [cl(x, Math.max(2, z.x0), Math.min(s.nx - 3, z.x1)), cl(y, Math.max(2, z.y0), Math.min(s.ny - 3, z.y1))];
}

/** A hash of everything that changes the water of a stage: tuning tables record it and tests compare. */
export function stageHash(s: StageDef): number {
  const bed = stageBed(s);
  // Only what changes the water or the readings: display and pacing fields (displayStep, beachStep,
  // speeds) and the GPU's guardDepth are left out, so tuning them needs no new sweep.
  const physics = {
    nx: s.nx, ny: s.ny, cell: s.cell, level: s.level, dt: s.dt, friction: s.friction, wetDepth: s.wetDepth,
    runSeconds: s.runSeconds, seed: s.seed, fixedDrop: s.fixedDrop, aimMinDepth: s.aimMinDepth, aimZone: s.aimZone,
    targetShore: s.targetShore, flags: s.flags, mass: s.mass, impact: s.impact, reflector: s.reflector, funnel: s.funnel,
  };
  let h = hash32(JSON.stringify(physics));
  // sample the terrain at full precision, rounded to a micrometre so that ulp noise does not matter
  let acc = '';
  for (let i = 0; i < bed.length; i += 7) acc += Math.round(bed[i]! * 1e6) + ',';
  h = hash32(h + ':' + acc);
  // the reflector's shape is code, not data: hash the cells it builds, so a change to it needs a new sweep
  if (s.reflector) {
    const walls = s.reflector.halfWidth.map((_, k) => reflectorCells(s, s.fixedDrop, k + 1).join(','));
    h = hash32(h + ':walls:' + walls.join('|'));
  }
  if (s.funnel) {
    const walls = s.funnel.mouths.map((_, k) => funnelCells(s, k + 1).join(','));
    h = hash32(h + ':funnel:' + walls.join('|'));
  }
  return h;
}

/** Centre of the target shore, in cells: where a reflector points. */
export function shoreCentre(s: StageDef): [number, number] {
  const t = s.targetShore;
  return [(t.x0 + t.x1) / 2, (t.y0 + t.y1) / 2];
}

/**
 * The cells of the reflector at a level (1 = the first purchase): a parabola with its focus on the
 * drop point, vertex `focal` cells behind it, opening toward the target shore's centre, built from
 * short segments one cell thick. Level 0, or a stage without the family, has no wall.
 */
export function reflectorCells(s: StageDef, drop: readonly [number, number], level: number): number[] {
  const r = s.reflector;
  if (!r || level < 1) return [];
  const hw = r.halfWidth[Math.min(level, r.halfWidth.length) - 1]!;
  const [tx, ty] = shoreCentre(s);
  let ux = tx - drop[0];
  let uy = ty - drop[1];
  const len = Math.hypot(ux, uy) || 1;
  ux /= len;
  uy /= len;
  const vx = -uy;
  const vy = ux;
  const at = (t: number): [number, number] => {
    const p = -r.focal + (t * t) / (4 * r.focal);
    return [drop[0] + ux * p + vx * t, drop[1] + uy * p + vy * t];
  };
  const set = new Set<number>();
  const step = 0.5;
  for (let t = -hw; t < hw - 1e-9; t += step) {
    const [x0, y0] = at(t);
    const [x1, y1] = at(Math.min(hw, t + step));
    for (const c of cellsInShape(s.nx, s.ny, { kind: 'segment', x0, y0, x1, y1, radius: 0.75 })) {
      // the wall stops where the scored shore begins: a wet wall crest must never count as run-up
      const cx = c % s.nx;
      const cy = (c - cx) / s.nx;
      const t = s.targetShore;
      if (cx >= t.x0 && cx <= t.x1 && cy >= t.y0 && cy <= t.y1) continue;
      set.add(c);
    }
  }
  return [...set].sort((a, b) => a - b);
}

/**
 * The cells of the funnel at a level (1 = the first purchase): two walls from the level's mouth to
 * the throat at the shoreline, then up the shore to the channel's end, mirrored about the finish's
 * row. They stand either side of the scored strip, never in it (a test holds the fjord to that), so
 * water piled against a wall never counts as run-up.
 */
export function funnelCells(s: StageDef, level: number): number[] {
  const f = s.funnel;
  if (!f || level < 1) return [];
  const [mx, mw] = f.mouths[Math.min(level, f.mouths.length) - 1]!;
  const [tx, tw, ex] = f.throat;
  const cy = s.flags[s.flags.length - 1]!.y;
  const set = new Set<number>();
  for (const side of [-1, 1]) {
    const legs = [
      { x0: mx, y0: cy + side * mw, x1: tx, y1: cy + side * tw },
      { x0: tx, y0: cy + side * tw, x1: ex, y1: cy + side * tw },
    ];
    for (const g of legs) for (const c of cellsInShape(s.nx, s.ny, { kind: 'segment', ...g, radius: 0.75 })) set.add(c);
  }
  return [...set].sort((a, b) => a - b);
}

/** The bed with the funnel standing: wall cells raised to `height` above the water or the ground, whichever is higher. */
export function funnelBed(s: StageDef, bed: ArrayLike<number>, level: number): Float64Array {
  const out = Float64Array.from(bed);
  if (!s.funnel) return out;
  for (const c of funnelCells(s, level)) out[c] = Math.max(out[c]!, s.level) + s.funnel.height;
  return out;
}

/** Cells of wall a family's level pays for when drawn: as many as its helper covers at that level. */
export function wallBudget(s: StageDef, family: WallFamily, level: number): number {
  if (level < 1) return 0;
  if (family === 'reflector') return s.reflector ? reflectorCells(s, s.fixedDrop, level).length : 0;
  return s.funnel ? funnelCells(s, level).length : 0;
}

/** The cells a wall family stands on: its drawn walls if it has any list, else its helper at this level. */
export function familyCells(s: StageDef, family: WallFamily, level: number, drop: readonly [number, number], drawn: Drawn = {}): number[] {
  if (level < 1) return [];
  const mine = drawn[family];
  if (mine) return cellsOf(s, mine);
  return family === 'reflector' ? reflectorCells(s, drop, level) : funnelCells(s, level);
}

/**
 * The bed with every wall the player owns standing at this drop point: the reflector's first
 * (crest `reflector.height` above the still water), then the funnel's (`funnel.height` above the
 * water or the ground). A family with drawn walls stands on those instead of its helper. The game
 * and spikes/water-big-wave both build the solver's bed through this; the sweep uses the helpers.
 */
export function wallsBed(
  s: StageDef,
  bed: ArrayLike<number>,
  drop: readonly [number, number],
  owned: { reflector: number; funnel: number },
  drawn: Drawn = {},
): Float64Array {
  const out = Float64Array.from(bed);
  if (s.reflector) {
    const crest = s.level + s.reflector.height;
    for (const c of familyCells(s, 'reflector', owned.reflector, drop, drawn)) out[c] = Math.max(out[c]!, crest);
  }
  if (s.funnel) for (const c of familyCells(s, 'funnel', owned.funnel, drop, drawn)) out[c] = Math.max(out[c]!, s.level) + s.funnel.height;
  return out;
}

/** The bed with the reflector standing: wall cells raised to the crest height (never lowered). */
export function reflectorBed(s: StageDef, bed: ArrayLike<number>, drop: readonly [number, number], level: number): Float64Array {
  const out = Float64Array.from(bed);
  if (!s.reflector) return out;
  const crest = s.level + s.reflector.height;
  for (const c of reflectorCells(s, drop, level)) out[c] = Math.max(out[c]!, crest);
  return out;
}

