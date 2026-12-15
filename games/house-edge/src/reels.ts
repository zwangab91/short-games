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

/**
 * Store screenshots (docs/platform.md section 5: 1920 x 1080 or larger, at least five, gameplay only,
 * captured from reel mode on a real GPU). Each shot reel ends on its picture: capture its last frame,
 *   npm run reel -w games/house-edge -- shot-coin --from 14 --to 14
 * (the `last` field below). Seeds were picked with the rules for a crooked device whose tool reads it.
 */
function shot(seed: number, start: string, last: number, down: (step: number) => string[]): Reel {
  return {
    seed,
    start,
    frames: last + 1,
    fps: 30,
    width: 1920,
    height: 1080,
    hud: true,
    input: makeInputLog(REEL_ACTIONS, STEP, (last + 1) * 2, (i) => ({ down: down(i) })),
  };
}

export const SHOTS: Record<string, Reel> = {
  /** A heavy coin in the air over a stack already leaning to the crooked line. */
  'shot-coin': shot(2, 'night1-table2-looks10', 14, (i) => (tap(i, 6) ? ['watch'] : [])),
  /** The ball spiralling into a magnet wheel. */
  'shot-wheel': shot(5, 'night4-table1-looks12', 12, (i) => (tap(i, 6) ? ['watch'] : [])),
  /** The back of a starved slot machine open on its bent pawl. */
  'shot-slots': shot(6, 'night6-table1-looks8', 80, (i) => (tap(i, 6) ? ['tool'] : [])),
  /** The mirror under the shells catches the claw palming the pea. */
  'shot-shells': shot(2, 'night6-table2-looks6', 80, (i) => (tap(i, 6) ? ['tool'] : [])),
  /** RIGGED on a loaded die, and 10,000 more rolls poured into the jar: Right. */
  'shot-reveal': shot(6, 'night2-table1-looks24', 200, (i) => [...(tap(i, 6) ? ['rigged'] : []), ...(i >= 20 && i < 70 ? ['stamp'] : [])]),
  /** The last of the candle guttering over a coin in the air. */
  'shot-gutter': shot(1, 'night1-table3-looks94', 14, (i) => (tap(i, 6) ? ['watch'] : [])),
};
Object.assign(REELS, SHOTS);

/**
 * The run a reel starts from, built through the rules: `night<N>-table<T>[-looks<L>]` opens night N,
 * stamps each table before T correctly, then takes L looks at table T.
 */
export function reelRun(reel: Reel): RunState {
  const m = /^night(\d+)-table(\d+)(?:-looks(\d+))?$/.exec(reel.start ?? '');
  if (!m) return newRun(reel.seed, { night: 1 });
  const s = newRun(reel.seed, { night: Number(m[1]) });
  apply(s, { type: 'next' });
  for (let t = 1; t < Number(m[2]); t++) {
    apply(s, { type: 'stamp', verdict: isRigged(s) ? 'rigged' : 'fair' });
    apply(s, { type: 'next' });
  }
  for (let i = 0; i < Number(m[3] ?? 0); i++) apply(s, { type: 'look' });
  return s;
}
