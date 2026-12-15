/* The save's shape, version and migrations, kept apart from main.ts so a test can check them.
   Version 2 (B3) adds `liveOddsUsed` for the achievement "finish without the live odds option".
   Version 3 (B5) adds the Graveyard Shift: its own slot, `shift`, so a shift never touches the
   campaign run; `shiftBoard`, the day's leaderboard that shift counts for; `dailyTaken`, the last day
   whose shift was started (each day's shift is played once; any later shift that day is practice, so
   nobody replays the day's tables to climb the board); and `shiftBest`. */
import type { SaveSpec } from '@short/kit';
import { isRunState, type RunState } from '../rules';

export interface SaveData {
  run: RunState | null;
  /** The first reveal cannot be skipped; later ones can. */
  seenReveal: boolean;
  /** The live-odds aid is on now. */
  liveOdds: boolean;
  /** The live-odds aid has been on at some point during this run. */
  liveOddsUsed: boolean;
  /** A Graveyard Shift in progress (or just ended), apart from the campaign run. */
  shift: RunState | null;
  /** The leaderboard `shift` is scored on ('graveyard-YYYY-MM-DD'), or null for a practice shift. */
  shiftBoard: string | null;
  /** The last day ('YYYY-MM-DD') whose daily shift was started here, or null. */
  dailyTaken: string | null;
  /** Most tables cleared in one shift on this machine. */
  shiftBest: number;
}

/** Fields version 3 added, as a version 2 save gets them. */
const V3 = { shift: null, shiftBoard: null, dailyTaken: null, shiftBest: 0 } as const;

export const SAVE_VERSION = 3;

export const saveSpec: SaveSpec<SaveData> = {
  game: 'house-edge',
  version: SAVE_VERSION,
  defaults: () => ({ run: null, seenReveal: false, liveOdds: false, liveOddsUsed: false, ...V3 }),
  migrate(data, from) {
    const d = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
    // v1 did not record whether the aid had been used; if it is on now, count it as used.
    if (from === 1) return { ...d, liveOddsUsed: d.liveOdds === true };
    // v2 had no Graveyard Shift.
    if (from === 2) return { ...d, ...V3 };
    return d;
  },
  validate(d) {
    if (!d || typeof d !== 'object') return false;
    const x = d as SaveData;
    return (
      (x.run === null || (isRunState(x.run) && x.run.mode === undefined)) &&
      (x.shift === null || (isRunState(x.shift) && x.shift.mode === 'graveyard')) &&
      (x.shiftBoard === null || typeof x.shiftBoard === 'string') &&
      (x.dailyTaken === null || typeof x.dailyTaken === 'string') &&
      typeof x.shiftBest === 'number' &&
      typeof x.seenReveal === 'boolean' &&
      typeof x.liveOdds === 'boolean' &&
      typeof x.liveOddsUsed === 'boolean'
    );
  },
};
