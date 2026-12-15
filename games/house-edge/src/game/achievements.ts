/* Achievements (docs/games/01-house-edge.md section 10), read from the run state alone, so a reload
   or a replay earns exactly the same ones. The ids are the names sent to `platform.unlock`, which on
   Steam are the achievement API names. A Graveyard Shift earns only its own three (10, 25 and 50
   tables cleared in one shift) and the two that mean the same anywhere (right in the dark, every tool).
   Pure: no DOM, no clock. */
import { DEVICE_IDS, marks, NIGHTS, type RunState } from '../rules';

export const ACHIEVEMENTS = [
  'NIGHT_CLEARED', // finish a night
  'CAMPAIGN_DONE', // finish the campaign
  'ALL_FIVE', // finish with all five fingers
  'ONE_LEFT', // finish with one finger
  'QUIET_NIGHT_CLEAN', // clear Night 7 without a false accusation
  'THIRD_OF_CANDLE', // clear a night with a third of the candle left
  'RIGHT_IN_THE_DARK', // stamp correctly in the dark
  'EVERY_TOOL', // use every tool
  'NO_LIVE_ODDS', // finish without the live odds option
  'SHIFT_10', // clear 10 tables in one Graveyard Shift
  'SHIFT_25', // clear 25
  'SHIFT_50', // clear 50
] as const;
export type AchievementId = (typeof ACHIEVEMENTS)[number];

/** What the rules do not know: whether the live-odds aid was ever on during this run. */
export interface RunExtras {
  liveOddsUsed: boolean;
}

/** The night the quiet-night achievement is about (spec: "clear Night 7"). */
export const QUIET_NIGHT = 7;

/** Tables cleared in one Graveyard Shift for SHIFT_10, SHIFT_25 and SHIFT_50. */
export const SHIFT_MARKS = { SHIFT_10: 10, SHIFT_25: 25, SHIFT_50: 50 } as const;

/** Every achievement the run has earned so far. Order follows ACHIEVEMENTS. */
export function earned(s: RunState, x: RunExtras): AchievementId[] {
  const got = new Set<AchievementId>();

  if (s.log.some((e) => e.dark && (e.stamp === 'rigged') === e.rigged)) got.add('RIGHT_IN_THE_DARK');
  const tools = new Set(s.log.filter((e) => e.usedTool).map((e) => e.device));
  if (DEVICE_IDS.every((d) => tools.has(d))) got.add('EVERY_TOOL');

  if (s.mode === 'graveyard') {
    const cleared = marks(s);
    for (const [id, n] of Object.entries(SHIFT_MARKS) as [AchievementId, number][]) if (cleared >= n) got.add(id);
    return ACHIEVEMENTS.filter((a) => got.has(a));
  }

  const done = s.phase === 'done';
  const clearedNights = done ? s.night : s.phase === 'nightCleared' ? s.night : s.night - 1;

  if (clearedNights >= 1) got.add('NIGHT_CLEARED');
  if (done) {
    got.add('CAMPAIGN_DONE');
    if (s.fingers === 5) got.add('ALL_FIVE');
    if (s.fingers === 1) got.add('ONE_LEFT');
    if (!x.liveOddsUsed) got.add('NO_LIVE_ODDS');
  }

  // Night 7 cleared: the attempt that cleared it (the last one logged for that night) has no RIGGED
  // stamp on an honest table.
  if (clearedNights >= QUIET_NIGHT) {
    const n7 = s.log.filter((e) => e.night === QUIET_NIGHT);
    const last = n7.length ? Math.max(...n7.map((e) => e.attempt)) : -1;
    if (last >= 0 && !n7.some((e) => e.attempt === last && e.stamp === 'rigged' && !e.rigged)) got.add('QUIET_NIGHT_CLEAN');
  }

  // A third of the candle left at the moment the night is cleared. Only the state at that moment
  // knows the wick, so this is checked on the cleared card (and the save keeps it through a reload).
  if ((s.phase === 'nightCleared' || done) && s.wick * 3 >= NIGHTS[s.night - 1]!.budget) got.add('THIRD_OF_CANDLE');

  return ACHIEVEMENTS.filter((a) => got.has(a));
}
