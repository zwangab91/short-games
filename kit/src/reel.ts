import type { InputLog } from './input';

/**
 * Reels: trailers, GIFs and store screenshots come from the game itself (docs/tech.md, section 7).
 *
 * A reel is a named, seeded script in the game. With `?reel=<name>` the game plays it:
 *   - with `?test=1` as well, frame by frame: `window.__test.frame(i)` advances the game to capture
 *     frame i at the reel's own frame rate, draws it, and resolves once it is on screen.
 *     `node tools/reel.cjs <game> <reel>` saves every frame as a PNG (slow in the container, but exact).
 *   - without it, in real time, for a screen recorder on the owner's machine.
 */
export interface Reel {
  /** Seed for the run (overrides ?seed). */
  seed: number;
  /** Frames to capture. */
  frames: number;
  /** Capture frame rate, default 30. Each frame advances the game by hz / fps steps. */
  fps?: number;
  /** Capture size in CSS pixels, default 1280 x 720. */
  width?: number;
  height?: number;
  /** Show the HUD, default false. */
  hud?: boolean;
  /** What the player does: a recording (input.stop()) or makeInputLog(...). */
  input?: InputLog;
  /** A game-specific starting point by name, e.g. 'night2-case3'. The game interprets it. */
  start?: string;
}

export interface ReelInfo {
  name: string;
  frames: number;
  fps: number;
  width: number;
  height: number;
  hud: boolean;
}

/** The reel named by ?reel=<name>, or null. Throws on an unknown name so a typo is loud. */
export function selectReel(reels: Record<string, Reel>, search: string): { name: string; reel: Reel } | null {
  const name = new URLSearchParams(search).get('reel');
  if (!name) return null;
  const reel = reels[name];
  if (!reel) throw new Error(`no reel "${name}" (this game has: ${Object.keys(reels).join(', ') || 'none'})`);
  return { name, reel };
}

export interface ReelPlayer {
  readonly info: ReelInfo;
  /** Fixed steps run so far by the player. */
  readonly steps: number;
  /** Advance to capture frame i (forward only; reload to start again), draw, and resolve once it is on screen. */
  frame(i: number): Promise<void>;
}

export function createReelPlayer(opts: {
  name: string;
  reel: Reel;
  /** The game's fixed-step rate. */
  hz: number;
  /** Run n fixed steps (loop.advance). */
  advance(n: number): void;
  draw(): void;
  /** Wait for the frame to reach the screen. Default: two animation frames. */
  present?: () => Promise<void>;
}): ReelPlayer {
  const { reel } = opts;
  const fps = reel.fps ?? 30;
  const info: ReelInfo = { name: opts.name, frames: reel.frames, fps, width: reel.width ?? 1280, height: reel.height ?? 720, hud: reel.hud ?? false };
  const present =
    opts.present ??
    (() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  let steps = 0;
  return {
    info,
    get steps() {
      return steps;
    },
    async frame(i) {
      const target = Math.round((i * opts.hz) / fps);
      if (target < steps) throw new Error(`reel frames only go forward (at step ${steps}, frame ${i} is step ${target}); reload to start again`);
      opts.advance(target - steps);
      steps = target;
      opts.draw();
      await present();
    },
  };
}
