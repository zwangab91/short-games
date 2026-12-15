import { makeInputLog, type Reel } from '@short/kit';

/* Reels: named, seeded scripts for trailers, GIFs and store shots (docs/tech.md, section 7).
     ?reel=spin&test=1   frame by frame, for `node tools/reel.cjs _template spin` (PNGs in out/reel/spin/)
     ?reel=spin          in real time, for a screen recorder
   The input is either a recording (window.__test.record() then stop(), pasted here as JSON) or
   scripted with makeInputLog, as below. */
const STEP = 1 / 60;

export const REELS: Record<string, Reel> = {
  spin: {
    seed: 7,
    frames: 60, // two seconds at 30 fps
    fps: 30,
    width: 960,
    height: 540,
    hud: false,
    input: makeInputLog(['spin', 'left', 'right'], STEP, 120, (i) => ({
      down: i >= 20 && i < 80 ? ['spin'] : [],
      axes: [i >= 40 && i < 70 ? -1 : 0, 0, 0, 0],
    })),
  },
};
