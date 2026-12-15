/* Devices, gaffs and tools: the tables in docs/games/01-house-edge.md section 4, as exact fractions.
   These numbers come from spikes/house-edge-balance/balance.py; test/tables.test.ts fails when the
   two disagree. To change one, change the script, rerun it, then change this file. */

export type DeviceId = 'coin' | 'die' | 'cards' | 'wheel' | 'drum' | 'slots' | 'shell';

/** probability = num / den, shown to the player exactly as written ("16 of 52", "1 in 6"). */
export interface Rate {
  num: number;
  den: number;
}
export interface Gaff {
  id: string;
  rate: Rate;
  subtle: boolean;
}
export interface Tool {
  id: string;
  cost: number;
  catches: Rate;
  criesWolf: Rate;
}
export interface Device {
  id: DeviceId;
  posted: Rate;
  /** True when a hit pays the House, so a rigged table hits more often than posted. */
  houseLikesHit: boolean;
  gaffs: [Gaff, Gaff];
  tool: Tool;
}

export const rate = (num: number, den: number): Rate => ({ num, den });
export const p = (r: Rate): number => r.num / r.den;

/** Watching one round costs this much wick. */
export const WATCH_COST = 1;
/** Fingers at the start of the campaign. */
export const START_FINGERS = 5;
/** Fingers the House sews back on when a night restarts. */
export const RESTART_FINGERS = 2;

export const DEVICES: Record<DeviceId, Device> = {
  coin: {
    id: 'coin',
    posted: rate(1, 2),
    houseLikesHit: true,
    gaffs: [
      { id: 'heavy', rate: rate(70, 100), subtle: false },
      { id: 'shaved', rate: rate(63, 100), subtle: true },
    ],
    tool: { id: 'scale', cost: 6, catches: rate(16, 20), criesWolf: rate(2, 20) },
  },
  die: {
    id: 'die',
    posted: rate(1, 6),
    houseLikesHit: true,
    gaffs: [
      { id: 'loaded', rate: rate(1, 3), subtle: false },
      { id: 'tapped', rate: rate(28, 100), subtle: true },
    ],
    tool: { id: 'float', cost: 6, catches: rate(17, 20), criesWolf: rate(3, 20) },
  },
  cards: {
    id: 'cards',
    posted: rate(16, 52),
    houseLikesHit: true,
    gaffs: [
      { id: 'stacked', rate: rate(26, 52), subtle: false },
      { id: 'salted', rate: rate(22, 52), subtle: true },
    ],
    tool: { id: 'uv', cost: 7, catches: rate(14, 20), criesWolf: rate(1, 20) },
  },
  wheel: {
    id: 'wheel',
    posted: rate(3, 12),
    houseLikesHit: true,
    gaffs: [
      { id: 'magnet', rate: rate(42, 100), subtle: false },
      { id: 'tilt', rate: rate(36, 100), subtle: true },
    ],
    tool: { id: 'level', cost: 6, catches: rate(15, 20), criesWolf: rate(3, 20) },
  },
  drum: {
    id: 'drum',
    posted: rate(5, 20),
    houseLikesHit: false,
    gaffs: [
      { id: 'short', rate: rate(10, 100), subtle: false },
      { id: 'light', rate: rate(14, 100), subtle: true },
    ],
    tool: { id: 'peek', cost: 8, catches: rate(17, 20), criesWolf: rate(2, 20) },
  },
  slots: {
    id: 'slots',
    posted: rate(1, 5),
    houseLikesHit: false,
    gaffs: [
      { id: 'starved', rate: rate(8, 100), subtle: false },
      { id: 'tight', rate: rate(12, 100), subtle: true },
    ],
    tool: { id: 'back', cost: 8, catches: rate(16, 20), criesWolf: rate(2, 20) },
  },
  shell: {
    id: 'shell',
    posted: rate(1, 3),
    houseLikesHit: false,
    gaffs: [
      { id: 'palmed', rate: rate(1, 6), subtle: false },
      { id: 'slow', rate: rate(22, 100), subtle: true },
    ],
    tool: { id: 'mirror', cost: 5, catches: rate(13, 20), criesWolf: rate(3, 20) },
  },
};

export const DEVICE_IDS = Object.keys(DEVICES) as DeviceId[];

export function gaffOf(device: DeviceId, gaff: string): Gaff {
  const g = DEVICES[device].gaffs.find((x) => x.id === gaff);
  if (!g) throw new Error(`unknown gaff ${device}/${gaff}`);
  return g;
}

/** Probability of a hit per round: the posted rate when fair, the gaff's rate when rigged. */
export function hitRate(device: DeviceId, gaff: string, rigged: boolean): number {
  return rigged ? p(gaffOf(device, gaff).rate) : p(DEVICES[device].posted);
}

/** Probability of a positive tool reading. */
export function toolRate(device: DeviceId, rigged: boolean): number {
  const t = DEVICES[device].tool;
  return p(rigged ? t.catches : t.criesWolf);
}
