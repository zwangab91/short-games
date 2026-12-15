/* One run as a state machine: aim, falling, sim, scoring, card. Pure; advanced once per fixed
   game step by main.ts. The rules decide when a run ends (a fixed number of solver steps after
   impact), never a wall-clock timer. The GPU is told what to do through events:
     impact  add the splash          solve  run k solver steps this game step
     settled the last step has run: read the score (stats arrive a frame or two later and come
             back as the 'scored' action)                                                    */
import { aimAllowed, clampAim, runSteps, splashFor, type Levels, type Splash } from '../sim/setup';
import type { StageDef } from './stages';
import type { RunResult } from './economy';

export type Phase = 'aim' | 'falling' | 'sim' | 'scoring' | 'card';

export interface RunState {
  phase: Phase;
  /** Game steps spent in the current phase. */
  t: number;
  /** Where the next (or current) drop lands, in cells. */
  drop: [number, number];
  /** Solver steps run since impact. */
  solved: number;
  /** Simulated seconds the playback has asked for since impact. */
  clock: number;
  skipping: boolean;
  /** The splash of the run in progress. */
  splash: Splash | null;
  /** The last finished run's reading. */
  result: RunResult | null;
}

export type RunAction =
  | { type: 'drop' }
  | { type: 'aimAt'; x: number; y: number }
  | { type: 'skip' }
  | { type: 'scored'; result: RunResult }
  | { type: 'again' };

export type RunEvent =
  | { type: 'dropped'; splash: Splash }
  | { type: 'impact'; splash: Splash }
  | { type: 'solve'; steps: number }
  | { type: 'settled' }
  | { type: 'result'; result: RunResult };

/** Game steps from release to impact. */
export const FALL_STEPS = 30;
/** Solver steps per game step while skipping to the end. */
export const SKIP_BURST = 160;

export function newRun(stage: StageDef, drop?: [number, number] | null): RunState {
  return { phase: 'aim', t: 0, drop: drop ? [drop[0], drop[1]] : [...stage.fixedDrop], solved: 0, clock: 0, skipping: false, splash: null, result: null };
}

export function speedAt(stage: StageDef, seconds: number): number {
  for (const s of stage.speeds) if (seconds < s.until) return s.x;
  return stage.speeds[stage.speeds.length - 1]!.x;
}

/**
 * Advance one game step of `stepSeconds`. `levels` and `canAim` describe what the player owns;
 * `bed` is the stage's terrain (to check aim points). Returns what the view and the GPU must do.
 */
export function stepRun(
  s: RunState,
  stage: StageDef,
  levels: Levels,
  canAim: boolean,
  bed: ArrayLike<number>,
  actions: RunAction[],
  stepSeconds: number,
): RunEvent[] {
  const ev: RunEvent[] = [];
  const total = runSteps(stage);
  for (const a of actions) {
    switch (a.type) {
      case 'aimAt': {
        const [x, y] = clampAim(stage, a.x, a.y);
        if ((s.phase === 'aim' || s.phase === 'card') && canAim && aimAllowed(stage, bed, x, y)) s.drop = [x, y];
        break;
      }
      case 'drop':
        if (s.phase === 'aim') {
          if (!canAim) s.drop = [...stage.fixedDrop];
          s.splash = splashFor(stage, levels, s.drop);
          s.phase = 'falling';
          s.t = 0;
          ev.push({ type: 'dropped', splash: s.splash });
        }
        break;
      case 'skip':
        if (s.phase === 'sim') s.skipping = true;
        break;
      case 'scored':
        if (s.phase === 'scoring') {
          s.result = a.result;
          s.phase = 'card';
          s.t = 0;
          ev.push({ type: 'result', result: a.result });
        }
        break;
      case 'again':
        if (s.phase === 'card') {
          s.phase = 'aim';
          s.t = 0;
          s.splash = null;
        }
        break;
    }
  }
  s.t += 1;
  if (s.phase === 'falling' && s.t >= FALL_STEPS) {
    s.phase = 'sim';
    s.t = 0;
    s.solved = 0;
    s.clock = 0;
    s.skipping = false;
    ev.push({ type: 'impact', splash: s.splash! });
  } else if (s.phase === 'sim') {
    let k: number;
    if (s.skipping) k = Math.min(SKIP_BURST, total - s.solved);
    else {
      s.clock += stepSeconds * speedAt(stage, s.clock);
      k = Math.min(total, Math.floor(s.clock / stage.dt + 1e-9)) - s.solved;
    }
    if (k > 0) {
      s.solved += k;
      ev.push({ type: 'solve', steps: k });
    }
    if (s.solved >= total) {
      s.phase = 'scoring';
      s.t = 0;
      ev.push({ type: 'settled' });
    }
  }
  return ev;
}
