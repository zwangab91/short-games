/* Turns a stage and the player's owned upgrades into solver inputs. Pure: shared by the game
   (WaterSim), the tuning sweep (WaterRef in Node) and the tests, so all three run the same water. */
import { hash32 } from '@short/kit';
import { stageBed, type Flag, type StageDef } from '../rules/stages';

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
  return s.level - bed[j * s.nx + i]! >= s.aimMinDepth;
}

/** A hash of everything that changes the water of a stage: tuning tables record it and tests compare. */
export function stageHash(s: StageDef): number {
  const bed = stageBed(s);
  // Only what changes the water or the readings: display and pacing fields (displayStep, beachStep,
  // speeds) and the GPU's guardDepth are left out, so tuning them needs no new sweep.
  const physics = {
    nx: s.nx, ny: s.ny, cell: s.cell, level: s.level, dt: s.dt, friction: s.friction, wetDepth: s.wetDepth,
    runSeconds: s.runSeconds, seed: s.seed, fixedDrop: s.fixedDrop, aimMinDepth: s.aimMinDepth,
    targetShore: s.targetShore, flags: s.flags, mass: s.mass, impact: s.impact,
  };
  let h = hash32(JSON.stringify(physics));
  // sample the terrain at full precision, rounded to a micrometre so that ulp noise does not matter
  let acc = '';
  for (let i = 0; i < bed.length; i += 7) acc += Math.round(bed[i]! * 1e6) + ',';
  h = hash32(h + ':' + acc);
  return h;
}
