import type { Rng } from '@short/kit';

/* Rules live in files like this one: plain data and functions, no DOM, no three.js, no clock,
   no Math.random. That is what lets Vitest and the balance simulations run them in Node. */

export interface GameState {
  step: number;
  angle: number;
  speed: number;
}

export function newGame(rng: Rng): GameState {
  return { step: 0, angle: 0, speed: 0.5 + rng.u() };
}

export function update(s: GameState, dt: number): void {
  s.step += 1;
  s.angle += s.speed * dt;
}
