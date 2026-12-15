import type { Rng } from '@short/kit';

/* Rules live in files like this one: plain data and functions, no DOM, no three.js, no clock,
   no Math.random. That is what lets Vitest and the balance simulations run them in Node.
   Input reaches the rules as a plain Actions object built from the kit's Input in main.ts,
   so the rules never know which device was used. */

export interface Actions {
  /** Held: spin three times as fast. */
  spin: boolean;
  /** Went down this step. */
  tap: boolean;
  /** -1..1: lean the cube. */
  tilt: number;
}
export const NO_ACTIONS: Actions = { spin: false, tap: false, tilt: 0 };

export interface GameState {
  step: number;
  angle: number;
  speed: number;
  tilt: number;
  /** Seconds spent spinning fast. */
  boosted: number;
  taps: number;
}

export function newGame(rng: Rng): GameState {
  return { step: 0, angle: 0, speed: 0.5 + rng.u(), tilt: 0, boosted: 0, taps: 0 };
}

/** What happened this step, for the view and the sound to react to. They never decide anything. */
export type GameEvent = { type: 'tap'; count: number };

export function update(s: GameState, dt: number, act: Actions = NO_ACTIONS): GameEvent[] {
  const events: GameEvent[] = [];
  s.step += 1;
  s.angle += s.speed * dt * (act.spin ? 3 : 1);
  if (act.spin) s.boosted += dt;
  if (act.tap) {
    s.taps += 1;
    events.push({ type: 'tap', count: s.taps });
  }
  const target = Math.max(-1, Math.min(1, act.tilt)) * 0.6;
  s.tilt += (target - s.tilt) * Math.min(1, 8 * dt);
  return events;
}
