/* Time per case at the table's real timing (docs/games/01-house-edge.md section 6 and B2's
   "median time per case from three scripted policies"). Scripted hands play Nights 1 and 2 through
   the step-counted controller: no thinking time, so these are lower bounds for a person. */
import { describe, expect, it } from 'vitest';
import { makeRng, seedFrom } from '@short/kit';
import { newRun, type PlayerId } from '../src/rules';
import { createController } from '../src/game/controller';
import { makeHands, median, playTimed, type Style } from '../src/game/drive';

const POLICIES: { id: PlayerId; style: Style; label: string }[] = [
  { id: 'careful', style: 'hold', label: 'careful, holds Watch (fast rounds)' },
  { id: 'careful', style: 'tap', label: 'careful, taps one round at a time' },
  { id: 'hasty', style: 'hold', label: 'hasty, holds Watch' },
];
const RUNS = 40; // seeds per policy and night

export function timingTable(nights = [1, 2], runs = RUNS) {
  return POLICIES.map((p) => {
    const secs: number[] = [];
    const perNight: Record<number, number[]> = {};
    for (const night of nights) {
      perNight[night] = [];
      for (let seed = 1; seed <= runs; seed++) {
        const c = createController(newRun(seed, { night }), true);
        const hands = makeHands(p.id, p.style, makeRng(seedFrom(seed, 'hands', p.id, p.style)));
        const cases = playTimed(c, hands);
        for (const k of cases) {
          secs.push(k.seconds);
          perNight[night]!.push(k.seconds);
        }
      }
    }
    return { ...p, cases: secs.length, median: median(secs), nights: Object.fromEntries(nights.map((n) => [n, median(perNight[n]!)])) };
  });
}

describe('time per case, Nights 1 and 2', () => {
  it(`three scripted policies over ${RUNS} seeds per night`, () => {
    const rows = timingTable();
    console.log('policy | cases | median s/case | Night 1 | Night 2');
    for (const r of rows) console.log(`${r.label} | ${r.cases} | ${r.median.toFixed(1)} | ${r.nights[1]!.toFixed(1)} | ${r.nights[2]!.toFixed(1)}`);
    const [hold, tap, hasty] = rows;
    // the first reveal is 6.5 s and cannot be skipped; later ones can be cut to 2 s
    for (const r of rows) expect(r.median).toBeGreaterThan(3);
    expect(tap!.median).toBeGreaterThan(hold!.median); // tapping one round at a time is slower than holding
    expect(hasty!.median).toBeLessThan(hold!.median); // the hasty player stops sooner
  });
});
