/* The save's shape, version and migrations, kept apart from main.ts so a test can check them.
   Version 2 (B3) adds `liveOddsUsed` for the achievement "finish without the live odds option". */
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
}

export const SAVE_VERSION = 2;

export const saveSpec: SaveSpec<SaveData> = {
  game: 'house-edge',
  version: SAVE_VERSION,
  defaults: () => ({ run: null, seenReveal: false, liveOdds: false, liveOddsUsed: false }),
  migrate(data, from) {
    const d = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
    // v1 did not record whether the aid had been used; if it is on now, count it as used.
    if (from === 1) return { ...d, liveOddsUsed: d.liveOdds === true };
    return d;
  },
  validate(d) {
    if (!d || typeof d !== 'object') return false;
    const x = d as SaveData;
    return (x.run === null || isRunState(x.run)) && typeof x.seenReveal === 'boolean' && typeof x.liveOdds === 'boolean' && typeof x.liveOddsUsed === 'boolean';
  },
};
