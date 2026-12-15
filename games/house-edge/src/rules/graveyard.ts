/* Graveyard Shift (milestone B5; docs/games/01-house-edge.md section 10): endless, one candle topped
   up after each correct stamp, cases drawn from every device with the subtle gaff more likely as the
   shift goes on, varied tips, no restarts. Score = cases cleared (correct stamps).

   Every number here comes from spikes/house-edge-balance/balance.py (its "graveyard" output in
   balance.json); test/graveyard.test.ts fails if they disagree. The script found that with five
   fingers no candle meets "the hasty player clears under 8", so the shift is worked with the two
   fingers the House sews back (owner question 8 in docs/questions/B.md).

   Pure: the case at index k is a function of the shift's seed and k alone. The daily seed is
   computed by the caller from the date; nothing here reads a clock. */
import { makeRng, seedFrom } from '@short/kit';
import { DEVICE_IDS, DEVICES, rate, type DeviceId, type Rate } from './props';

export const GRAVEYARD = {
  /** Fingers at the start of a shift; there are no restarts. */
  fingers: 2,
  /** The candle's full height, and what it starts at. */
  candle: 120,
  /** Wick added after each correct stamp, never past `candle`. */
  topup: 40,
  /** By this case (0-based) every gaff is the subtle one; before it, the chance rises evenly from 0. */
  ramp: 20,
  /** The tip on each table, drawn uniformly from this list (1 in 2 twice as often as the others). */
  priors: [rate(1, 4), rate(1, 2), rate(1, 2), rate(3, 4)] as Rate[],
  /** The players' rule for a shift: spend at most 1/reserve of the wick left on one case. */
  reserve: 2,
} as const;

/** Every device, in a fixed order, for the uniform draw. */
export const GRAVEYARD_DEVICES: readonly DeviceId[] = DEVICE_IDS;

export interface ShiftCase {
  device: DeviceId;
  gaff: string;
  prior: Rate;
  /** True when a tip slip states the prior (anything but the House's standing 1 in 2). */
  tip: boolean;
}

/** The generator of case k's table, separate from the case's own outcome streams. */
export function shiftCaseSeed(seed: number, k: number): number {
  return seedFrom(seed, 'graveyard', 'case', k);
}

/** Case k (0-based) of the shift with this seed. */
export function shiftCase(seed: number, k: number): ShiftCase {
  const rng = makeRng(shiftCaseSeed(seed, k)).fork('table');
  const device = GRAVEYARD_DEVICES[rng.int(GRAVEYARD_DEVICES.length)]!;
  const subtle = rng.u() < Math.min(1, k / GRAVEYARD.ramp);
  const gaff = DEVICES[device].gaffs[subtle ? 1 : 0].id;
  const prior = GRAVEYARD.priors[rng.int(GRAVEYARD.priors.length)]!;
  return { device, gaff, prior: { ...prior }, tip: prior.num * 2 !== prior.den };
}

/**
 * The seed of the day's shift, the same for everyone: the date as the caller's calendar gives it
 * (year, month 1-12, day). The caller reads the clock; this only turns a date into a seed.
 */
export function dailySeed(year: number, month: number, day: number): number {
  return seedFrom('house-edge', 'graveyard', year, month, day);
}
