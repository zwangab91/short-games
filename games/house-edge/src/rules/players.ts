/* The nine simulated players (docs/games/01-house-edge.md section 4, "Who gets through").

   Each player is a policy: it reads only what a person at the table can see (the case on the
   table: device, gaff, prior, looks, hits, tool reading; the wick left; the night's case list) and
   never the truth (isRigged, trueRate). It plays through the real reducer in run.ts, so the
   balance test measures the game as built, not a copy of it.

   The strategies replicate STRATS, play_case, play_night and run_campaign in
   spikes/house-edge-balance/balance.py exactly; test/balance.*.test.ts checks the outcome against
   balance.json. The constants below (taus, the per-case cap of 80, MAX_RESTARTS) are that
   script's; change them there first.

   Pure: no DOM, no clock, no Math.random. The policy's own coin (the tie-break when the evidence is
   exactly balanced) comes from an Rng the caller passes in, seeded apart from the rules streams. */
import { makeRng, seedFrom, type Rng } from '@short/kit';
import { nightSpec, NIGHT_COUNT } from './campaign';
import { GRAVEYARD } from './graveyard';
import { llrCounts, llrTool } from './odds';
import { DEVICE_IDS, DEVICES, p, WATCH_COST, type DeviceId } from './props';
import { apply, newRun, newShift, type Action, type CaseState, type LogEntry, type RunState, type Verdict } from './run';

export type PlayerId = 'careful' | 'steady' | 'steadyNoTools' | 'hasty' | 'watch10' | 'watch5' | 'streak3' | 'alwaysRigged' | 'alwaysFair';

/** In the spec's order. `name` is exactly the key balance.py writes under "strategies" in balance.json. */
export const PLAYERS: { id: PlayerId; name: string }[] = [
  { id: 'careful', name: 'careful (stops at 95% sure, uses tools)' },
  { id: 'steady', name: 'steady (stops at 90% sure, uses tools)' },
  { id: 'steadyNoTools', name: 'steady, never uses tools' },
  { id: 'hasty', name: 'hasty (stops at 75% sure)' },
  { id: 'watch10', name: 'watches 10 and decides' },
  { id: 'watch5', name: 'watches 5 and decides' },
  { id: 'streak3', name: 'accuses on a streak of 3 (12 looks)' },
  { id: 'alwaysRigged', name: 'always stamps RIGGED' },
  { id: 'alwaysFair', name: 'always stamps FAIR' },
];

/** balance.py MAX_RESTARTS: a simulated campaign gives up after this many night restarts. */
export const MAX_RESTARTS = 30;
/** balance.py STRATS: the most wick a "bayes" player spends on one case. */
export const PER_CASE_CAP = 80;

type Strategy =
  /** Sequential: tool first if it fits the case's share, then look until the posterior reaches tau or the share is spent. */
  | { kind: 'bayes'; thr: number; cap: number; tools: boolean }
  /** Watch n (or what wick allows), stamp the likelier count, ignoring the stated prior. */
  | { kind: 'fixed'; n: number }
  /** Accuse on `run` House-favoured outcomes in a row within n looks, else call it fair. */
  | { kind: 'streak'; n: number; run: number }
  /** Stamp at once without looking. */
  | { kind: 'always'; verdict: Verdict };

/** log(tau / (1 - tau)): the log-odds at which a bayes player is sure enough to stamp. */
const logOdds = (tau: number): number => Math.log(tau / (1 - tau));

const STRATEGIES: Record<PlayerId, Strategy> = {
  careful: { kind: 'bayes', thr: logOdds(0.95), cap: PER_CASE_CAP, tools: true },
  steady: { kind: 'bayes', thr: logOdds(0.9), cap: PER_CASE_CAP, tools: true },
  steadyNoTools: { kind: 'bayes', thr: logOdds(0.9), cap: PER_CASE_CAP, tools: false },
  hasty: { kind: 'bayes', thr: logOdds(0.75), cap: PER_CASE_CAP, tools: false },
  watch10: { kind: 'fixed', n: 10 },
  watch5: { kind: 'fixed', n: 5 },
  streak3: { kind: 'streak', n: 12, run: 3 },
  alwaysRigged: { kind: 'always', verdict: 'rigged' },
  alwaysFair: { kind: 'always', verdict: 'fair' },
};

/* Per device and gaff, what one look or one tool reading is worth (log-likelihood ratio, rigged
   against fair), taken from odds.ts so the players weigh evidence exactly as the posterior shown
   to the player does. llrCounts(d, g, 1, 1) is log(p1/p0) and llrCounts(d, g, 1, 0) is
   log((1-p1)/(1-p0)), bit for bit, so hits*hit + misses*miss equals llrCounts(d, g, looks, hits). */
interface Weights {
  hit: number;
  miss: number;
  toolPos: number;
  toolNeg: number;
  toolCost: number;
  /** balance.py: house_hit_is_one = p1 > p0. A hit favours the House when the gaff hits more than posted. */
  houseLikesHit: boolean;
}
const WEIGHTS = {} as Record<DeviceId, Record<string, Weights>>;
for (const d of DEVICE_IDS) {
  const dev = DEVICES[d];
  const byGaff: Record<string, Weights> = {};
  for (const g of dev.gaffs) {
    byGaff[g.id] = {
      hit: llrCounts(d, g.id, 1, 1),
      miss: llrCounts(d, g.id, 1, 0),
      toolPos: llrTool(d, true),
      toolNeg: llrTool(d, false),
      toolCost: dev.tool.cost,
      houseLikesHit: p(g.rate) > p(dev.posted),
    };
  }
  WEIGHTS[d] = byGaff;
}

function weights(device: DeviceId, gaff: string): Weights {
  const w = WEIGHTS[device]?.[gaff];
  if (!w) throw new Error(`unknown gaff ${device}/${gaff}`);
  return w;
}

const LOOK: Action = Object.freeze({ type: 'look' });
const TOOL: Action = Object.freeze({ type: 'tool' });
const NEXT: Action = Object.freeze({ type: 'next' });
const STAMP_RIGGED: Action = Object.freeze({ type: 'stamp', verdict: 'rigged' });
const STAMP_FAIR: Action = Object.freeze({ type: 'stamp', verdict: 'fair' });

/** balance.py: `say = L > 0 if L != 0 else rng.random() < .5`. */
function stampBy(l: number, rng: Rng): Action {
  if (l > 0) return STAMP_RIGGED;
  if (l < 0) return STAMP_FAIR;
  return rng.u() < 0.5 ? STAMP_RIGGED : STAMP_FAIR;
}

/* The streak player has to remember the order of what it saw; the state keeps only counts. The
   memory is keyed on the case object (run.ts makes a new one for every case and every restart) and
   caught up from the counts at each call. If it is asked about a case it did not watch round by
   round (a reloaded state with mixed outcomes already on the table), the order is unknown and the
   run starts again from zero. */
interface StreakMemo {
  looks: number;
  hits: number;
  run: number;
}
const streakMemo = new WeakMap<CaseState, StreakMemo>();

function streakRun(cur: CaseState, houseLikesHit: boolean): number {
  let m = streakMemo.get(cur);
  if (!m || m.looks > cur.looks || m.hits > cur.hits) {
    m = { looks: 0, hits: 0, run: 0 };
    streakMemo.set(cur, m);
  }
  const d = cur.looks - m.looks;
  if (d > 0) {
    const h = cur.hits - m.hits;
    if (h === 0 || h === d) {
      const favoured = (h > 0) === houseLikesHit;
      m.run = favoured ? m.run + d : 0;
    } else {
      m.run = 0;
    }
    m.looks = cur.looks;
    m.hits = cur.hits;
  }
  return m.run;
}

/**
 * The next action of player `id`. In an open case (phase 'case', not yet stamped) it is a look, the
 * tool or a stamp, always one that legal(state) allows; anywhere else it is 'next'. `rng` is used
 * only for the coin that breaks an exact tie in the evidence.
 */
export function decide(state: RunState, id: PlayerId, rng: Rng): Action {
  const cur = state.current;
  if (state.phase !== 'case' || cur.stamp !== null) return NEXT;
  const st = STRATEGIES[id];
  const canLook = state.wick >= WATCH_COST;
  switch (st.kind) {
    case 'always':
      return st.verdict === 'rigged' ? STAMP_RIGGED : STAMP_FAIR;
    case 'fixed': {
      // n = min(n, wick at case start): looking while looks < n and a look is affordable is the same thing.
      if (cur.looks < st.n && canLook) return LOOK;
      const w = weights(cur.device, cur.gaff);
      return stampBy(cur.hits * w.hit + (cur.looks - cur.hits) * w.miss, rng);
    }
    case 'streak': {
      const w = weights(cur.device, cur.gaff);
      const run = streakRun(cur, w.houseLikesHit);
      if (run >= st.run) return STAMP_RIGGED;
      if (cur.looks < st.n && canLook) return LOOK;
      return STAMP_FAIR;
    }
    case 'bayes': {
      const w = weights(cur.device, cur.gaff);
      // Rebuild the case's budget as it stood when the case began (balance.py play_night/play_case):
      // cap = min(80, max(1, left // casesLeft), left), with left the night's wick at case start.
      const spent = cur.looks * WATCH_COST + (cur.tool !== null ? w.toolCost : 0);
      const left = state.wick + spent;
      // In a Graveyard Shift there is no night to share out: spend at most 1/reserve of what is left
      // (balance.py gy_run: min(80, max(0, wick // GY_RESERVE)), then play_case caps it at the wick).
      const share =
        state.mode === 'graveyard'
          ? Math.floor(left / GRAVEYARD.reserve)
          : Math.max(1, Math.floor(left / (nightSpec(state.night).cases.length - state.caseIndex)));
      const cap = Math.min(st.cap, share, left);
      // Tool first, before any look, and only if it fits the case's share.
      if (st.tools && cur.toolAllowed && cur.tool === null && cur.looks === 0 && w.toolCost <= cap) return TOOL;
      const q = p(cur.prior);
      let l = Math.log(q / (1 - q));
      if (cur.tool !== null) l += cur.tool.positive ? w.toolPos : w.toolNeg;
      l += cur.hits * w.hit + (cur.looks - cur.hits) * w.miss;
      if (Math.abs(l) < st.thr && spent + WATCH_COST <= cap && canLook) return LOOK;
      return stampBy(l, rng);
    }
  }
}

/** Plays the current case to its stamp (the state is left at the reveal). Null when no case is open. */
export function playCase(state: RunState, id: PlayerId, rng: Rng): LogEntry | null {
  if (state.phase !== 'case' || state.current.stamp !== null) return null;
  for (;;) {
    const a = decide(state, id, rng);
    const ev = apply(state, a);
    if (a.type === 'stamp') return state.log[state.log.length - 1] ?? null;
    if (ev.length === 0) throw new Error(`player ${id} chose an illegal ${a.type}`);
  }
}

/**
 * Plays from the current position until the night is cleared or restarts (or the run is done),
 * stepping through the night card, reveals and restart card with 'next'. Starting on a
 * 'nightCleared' or 'nightRestart' card, it first steps past it, so calling it again plays on.
 * Returns the log entries (one per stamp) it produced.
 */
export function playNight(state: RunState, id: PlayerId, rng: Rng): LogEntry[] {
  const start = state.log.length;
  if (state.phase === 'nightCleared' || state.phase === 'nightRestart') apply(state, NEXT);
  for (;;) {
    const ph = state.phase;
    if (ph === 'case') playCase(state, id, rng);
    else if (ph === 'nightIntro' || ph === 'reveal') apply(state, NEXT);
    else break; // nightCleared, nightRestart, done
  }
  return state.log.slice(start);
}

/** Wick a stamped case cost: its looks and its tool. */
function wickOf(e: LogEntry): number {
  return e.looks * WATCH_COST + (e.usedTool ? DEVICES[e.device].tool.cost : 0);
}

function isWrong(e: LogEntry): boolean {
  return (e.stamp === 'rigged') !== e.rigged;
}

export interface CampaignResult {
  /** Wrong stamps over the whole campaign, failed attempts included. */
  wrong: number;
  /** Night restarts. MAX_RESTARTS (or opts.maxRestarts) when the player gave up. */
  restarts: number;
  /** Finished with no restart. */
  clean: boolean;
  /** Wick spent over the whole campaign, failed attempts included. */
  wick: number;
  stamps: number;
}

/**
 * One whole campaign from newRun(seed) to 'done' through the real reducer, as balance.py's
 * run_campaign: it stops early once the run has restarted `maxRestarts` times (default 30).
 */
export function simulateCampaign(seed: number, id: PlayerId, opts: { maxRestarts?: number } = {}): CampaignResult {
  const maxRestarts = opts.maxRestarts ?? MAX_RESTARTS;
  const s = newRun(seed);
  const rng = makeRng(seedFrom(seed, 'player', id));
  let wrong = 0;
  let wick = 0;
  let stamps = 0;
  while (s.phase !== 'done') {
    const start = s.log.length;
    playNight(s, id, rng);
    for (let i = start; i < s.log.length; i++) {
      const e = s.log[i] as LogEntry;
      stamps++;
      wick += wickOf(e);
      if (isWrong(e)) wrong++;
    }
    if (s.phase === 'nightRestart' && s.restarts >= maxRestarts) break;
  }
  return { wrong, restarts: s.restarts, clean: s.restarts === 0, wick, stamps };
}

export interface FirstPassResult {
  stamps: number;
  wrong: number;
  /** Wick spent over the eight nights. */
  wick: number;
}

/**
 * Every night played once, each from newRun(seed, { night, fingers: 99 }) with its full budget, so
 * no stamp is cut short by a restart. This is how balance.py measures "wrong stamps per 100" and
 * "wick used on first pass".
 */
export function firstPass(seed: number, id: PlayerId): FirstPassResult {
  const rng = makeRng(seedFrom(seed, 'player', id, 'firstPass'));
  let stamps = 0;
  let wrong = 0;
  let wick = 0;
  for (let night = 1; night <= NIGHT_COUNT; night++) {
    const s = newRun(seed, { night, fingers: 99 });
    for (const e of playNight(s, id, rng)) {
      stamps++;
      wick += wickOf(e);
      if (isWrong(e)) wrong++;
    }
  }
  return { stamps, wrong, wick };
}

/** The columns of balance.json "strategies" (and of the table in the spec), measured through the reducer. */
export interface PlayerStats {
  wrongPer100: number;
  restarts: number;
  /** Share of campaigns finished with no restart. */
  clean: number;
  /** Mean wick used on first pass (all eight nights). */
  wick: number;
  /** Standard deviation of one first pass's wick, for the standard error of `wick`. */
  wickSd: number;
  campaigns: number;
  passes: number;
}

/**
 * Measures one player as balance.py does: `campaigns` campaigns (seeds seed+1 .. seed+campaigns)
 * for restarts and the clean rate; `passes` first passes (seeds seed+1e6+1 ..) for wrong stamps per
 * 100 and wick.
 */
export function measurePlayer(id: PlayerId, opts: { campaigns: number; passes: number; seed?: number }): PlayerStats {
  const base = opts.seed ?? 0;
  let restarts = 0;
  let clean = 0;
  for (let i = 1; i <= opts.campaigns; i++) {
    const r = simulateCampaign(base + i, id);
    restarts += r.restarts;
    if (r.clean) clean++;
  }
  let stamps = 0;
  let wrong = 0;
  let wick = 0;
  let wick2 = 0;
  for (let i = 1; i <= opts.passes; i++) {
    const r = firstPass(base + 1_000_000 + i, id);
    stamps += r.stamps;
    wrong += r.wrong;
    wick += r.wick;
    wick2 += r.wick * r.wick;
  }
  const n = opts.passes;
  const meanWick = n > 0 ? wick / n : 0;
  return {
    wrongPer100: stamps > 0 ? (100 * wrong) / stamps : 0,
    restarts: opts.campaigns > 0 ? restarts / opts.campaigns : 0,
    clean: opts.campaigns > 0 ? clean / opts.campaigns : 0,
    wick: meanWick,
    wickSd: n > 1 ? Math.sqrt(Math.max(0, (wick2 - n * meanWick * meanWick) / (n - 1))) : 0,
    campaigns: opts.campaigns,
    passes: n,
  };
}

/** Plays a Graveyard Shift from its current position to its end. Returns the log entries it produced. */
export function playShift(state: RunState, id: PlayerId, rng: Rng, maxCases = 400): LogEntry[] {
  if (state.mode !== 'graveyard') throw new Error('playShift needs a shift (newShift)');
  const start = state.log.length;
  while (state.phase !== 'done' && state.log.length - start < maxCases) {
    if (state.phase === 'case') playCase(state, id, rng);
    else apply(state, NEXT);
  }
  return state.log.slice(start);
}

/** One whole shift by player `id`: the score (cases cleared) and how many tables it saw. */
export function simulateShift(seed: number, id: PlayerId): { score: number; cases: number } {
  const s = newShift(seed);
  const log = playShift(s, id, makeRng(seedFrom(seed, 'shift-hands', id)));
  return { score: log.filter((e) => e.stamp === (e.rigged ? 'rigged' : 'fair')).length, cases: log.length };
}
