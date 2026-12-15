import { makeInputLog, type Reel } from '@short/kit';
import { apply, isRigged, newRun, type RunState } from './rules';

/* Reels: named, seeded scripts for trailers, GIFs and store shots (docs/tech.md section 7; spec B4:
   "two reel scripts (a full case; a stamp and reveal)").
     ?reel=case&test=1   frame by frame, for `npm run reel -w games/house-edge -- case` (PNGs in out/reel/case/)
     ?reel=case          in real time, for a screen recorder on the owner's machine
   Both start at Night 1, table 2 (table 1 stamped right through the rules), so the scale is on the
   table. The seeds were picked with the rules: seed 2 is a heavy coin that shows it and a scale that
   reads it right; seed 1 is a heavy coin that gives 7 heads in its first 14 looks and a scale that
   wrongly reads honest, which is what the tool's printed reliability allows. Nothing is staged: the
   same seed and inputs play the same game for anyone. */
const STEP = 1 / 60;
/** Same names, same order as the actions in main.ts. */
export const REEL_ACTIONS = ['watch', 'point', 'next', 'tool', 'fair', 'rigged', 'stamp'] as const;

const tap = (i: number, at: number, len = 4) => i >= at && i < at + len;

export const REELS: Record<string, Reel> = {
  /** A whole case: read the papers, tap three looks, hold to fast-watch, the scale, RIGGED, the reveal. */
  case: {
    seed: 2,
    start: 'night1-table2',
    frames: 700, // 23.3 s at 30 fps
    fps: 30,
    width: 1280,
    height: 720,
    hud: true,
    input: makeInputLog(REEL_ACTIONS, STEP, 1400, (i) => ({
      down: [
        ...(tap(i, 50) || tap(i, 125) || tap(i, 200) || (i >= 285 && i < 640) ? ['watch'] : []),
        ...(tap(i, 700) ? ['tool'] : []),
        ...(tap(i, 905) ? ['rigged'] : []),
        ...(i >= 935 && i < 985 ? ['stamp'] : []),
      ],
    })),
  },
  /** A stamp and its reveal: an even stack, the scale says honest, FAIR, and the House takes a finger. */
  stamp: {
    seed: 1,
    start: 'night1-table2-looks14',
    frames: 430, // 14.3 s
    fps: 30,
    width: 1280,
    height: 720,
    hud: true,
    input: makeInputLog(REEL_ACTIONS, STEP, 860, (i) => ({
      down: [...(tap(i, 45) ? ['tool'] : []), ...(tap(i, 250) ? ['fair'] : []), ...(i >= 275 && i < 325 ? ['stamp'] : [])],
    })),
  },
};

/** The run a reel starts from, built through the rules. */
export function reelRun(reel: Reel): RunState {
  const s = newRun(reel.seed, { night: 1 });
  const m = /^night1-table2(?:-looks(\d+))?$/.exec(reel.start ?? '');
  if (!m) return s;
  apply(s, { type: 'next' });
  apply(s, { type: 'stamp', verdict: isRigged(s) ? 'rigged' : 'fair' });
  apply(s, { type: 'next' });
  for (let i = 0; i < Number(m[1] ?? 0); i++) apply(s, { type: 'look' });
  return s;
}
