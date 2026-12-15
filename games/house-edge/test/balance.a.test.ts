/* Balance, part A: careful, steady, steady without tools (docs/games/01-house-edge.md section 9;
   part B is balance.b.test.ts). The simulated players in src/rules/players.ts play through the real
   reducer; what they score must agree with spikes/house-edge-balance/balance.json, written by
   balance.py. Split in two files so Vitest runs the halves in parallel workers.

   Sample, as balance.py: 6,000 seeded campaigns per player (seeds 1..6000) for the restart and
   no-restart columns, and 1,500 first passes (each night once, 99 fingers, seeds 1,000,001..) for
   wrong stamps per 100 and wick.

   Tolerances against the script and the standard error (SE) of the TS-minus-script difference:
   - no-restart rate within 4 points. Worst case is steady without tools (about 70%):
     SE = sqrt(0.7 * 0.3 * (1/6000 + 1/6000)) = 0.84 points, so 4 points is 4.8 SE.
   - wrong stamps per 100 within 3 points. 27 stamps a pass, 40,500 a side; at worst (50%)
     SE = sqrt(0.25 * 2 / 40500) = 0.35 points, so 3 points is 8.5 SE.
   - wick on first pass within 4 SE (at least 1 wick), the SE taken from the TS sample's spread.
   Each test also asserts its margin is at least 3 SE, so cutting the sample fails loudly. */
import { describe, expect, it } from 'vitest';
import balance from '../../../spikes/house-edge-balance/balance.json';
import { TOTAL_CASES } from '../src/rules/campaign';
import { measurePlayer, PLAYERS, type PlayerId, type PlayerStats } from '../src/rules/players';

const CAMPAIGNS = 6000;
const PASSES = 1500;
/** T in balance.py main(): campaigns and first passes per player behind balance.json. */
const SCRIPT_CAMPAIGNS = 6000;
const SCRIPT_PASSES = 1500;
const CLEAN_TOL = 4; // points
const WRONG_TOL = 3; // per 100 stamps

interface ScriptRow {
  wrong_per_100: number;
  restarts: number;
  clean: number;
  wick: number;
}
const script = balance.strategies as Record<string, ScriptRow>;

function nameOf(id: PlayerId): string {
  const p = PLAYERS.find((x) => x.id === id);
  if (!p) throw new Error(`no player ${id}`);
  return p.name;
}

function scriptRow(id: PlayerId): ScriptRow {
  const r = script[nameOf(id)];
  if (!r) throw new Error(`balance.json has no strategy "${nameOf(id)}"`);
  return r;
}

const measured = new Map<PlayerId, PlayerStats>();

function measureAndCompare(id: PlayerId): void {
  const ts = measurePlayer(id, { campaigns: CAMPAIGNS, passes: PASSES });
  measured.set(id, ts);
  const py = scriptRow(id);

  const seClean = 100 * Math.sqrt((ts.clean * (1 - ts.clean)) / CAMPAIGNS + (py.clean * (1 - py.clean)) / SCRIPT_CAMPAIGNS);
  expect(CLEAN_TOL, 'no-restart tolerance is at least 3 SE').toBeGreaterThanOrEqual(3 * seClean);
  expect(Math.abs(100 * (ts.clean - py.clean)), `${id}: no-restart rate (points)`).toBeLessThanOrEqual(CLEAN_TOL);

  const pw = ts.wrongPer100 / 100;
  const qw = py.wrong_per_100 / 100;
  const seWrong = 100 * Math.sqrt((pw * (1 - pw)) / (PASSES * TOTAL_CASES) + (qw * (1 - qw)) / (SCRIPT_PASSES * TOTAL_CASES));
  expect(WRONG_TOL, 'wrong-stamp tolerance is at least 3 SE').toBeGreaterThanOrEqual(3 * seWrong);
  expect(Math.abs(ts.wrongPer100 - py.wrong_per_100), `${id}: wrong stamps per 100`).toBeLessThanOrEqual(WRONG_TOL);

  const wickTol = Math.max(1, 4 * ts.wickSd * Math.sqrt(1 / PASSES + 1 / SCRIPT_PASSES));
  expect(Math.abs(ts.wick - py.wick), `${id}: wick on first pass (tolerance ${wickTol.toFixed(1)})`).toBeLessThanOrEqual(wickTol);
}

const COLS = ['Player', 'Clean TS', 'script', 'Wrong/100 TS', 'script', 'Restarts TS', 'script', 'Wick TS', 'script'];
const row = (cells: string[]): string => `| ${cells.map((c, i) => (i === 0 ? c.padEnd(13) : c.padStart((COLS[i] ?? '').length))).join(' | ')} |`;

function table(ids: PlayerId[]): string {
  const lines = [`TS: ${CAMPAIGNS} campaigns, ${PASSES} first passes per player; script: balance.json`, row(COLS)];
  for (const id of ids) {
    const ts = measured.get(id);
    if (!ts) continue;
    const py = scriptRow(id);
    lines.push(
      row([
        id,
        `${(100 * ts.clean).toFixed(1)}%`,
        `${(100 * py.clean).toFixed(1)}%`,
        ts.wrongPer100.toFixed(1),
        py.wrong_per_100.toFixed(1),
        ts.restarts.toFixed(2),
        py.restarts.toFixed(2),
        ts.wick.toFixed(0),
        py.wick.toFixed(0),
      ]),
    );
  }
  return lines.join('\n');
}

const IDS: PlayerId[] = ['careful', 'steady', 'steadyNoTools'];

describe('balance A: simulated players against balance.json', () => {
  it('names the nine players exactly as balance.json does, in its order', () => {
    expect(PLAYERS.map((p) => p.name)).toEqual(Object.keys(balance.strategies));
    expect(PLAYERS.map((p) => p.id)).toEqual(['careful', 'steady', 'steadyNoTools', 'hasty', 'watch10', 'watch5', 'streak3', 'alwaysRigged', 'alwaysFair']);
  });

  for (const id of IDS) {
    it(`${id} agrees with the script`, () => measureAndCompare(id), 60_000);
  }

  it('meets the design targets (balance.py --check) and prints the table', () => {
    console.log(table(IDS));
    const get = (id: PlayerId): PlayerStats => {
      const s = measured.get(id);
      if (!s) throw new Error(`${id} was not measured`);
      return s;
    };
    expect(get('careful').clean, 'careful play should usually finish without a restart').toBeGreaterThanOrEqual(0.85);
    expect(get('steadyNoTools').clean, 'tools should matter').toBeLessThan(get('steady').clean);
  });
});
