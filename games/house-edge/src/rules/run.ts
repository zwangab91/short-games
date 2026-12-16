/* The run: state and the reducer (docs/games/01-house-edge.md sections 3 and 8).

   Pure: no DOM, no clock, no Math.random. Every outcome is a function of the run seed and the
   counters in the state, so a saved state reloads to exactly the same position and quitting can
   never re-roll a round or a truth.

   Randomness, one generator per case, forked by purpose so nothing cosmetic can change an outcome:
     case  = makeRng(seedFrom(seed, 'night', night, 'attempt', attempt, 'case', caseIndex))
     truth    one draw: rigged when u < prior
     looks    draw i is round i: a hit when u < the table's true rate
     tool     one draw: positive when u < catches (rigged) or criesWolf (fair)
     cosmetic fork(i) for round i: which face, card, pocket; always consistent with the hit
     jar      the 10,000-round reveal
   A Graveyard Shift (mode 'graveyard', ./graveyard.ts) uses seedFrom(seed, 'graveyard', 'case', k)
   for case k instead, with the same forks; its table is drawn from a separate 'table' fork.     */
import { makeRng, seedFrom, type Rng } from '@short/kit';
import { caseSpec, nightSpec, NIGHT_COUNT } from './campaign';
import { GRAVEYARD, shiftCase, shiftCaseSeed } from './graveyard';
import { DEVICES, hitRate, p, RESTART_FINGERS, START_FINGERS, toolRate, WATCH_COST, type DeviceId, type Rate } from './props';

export type Verdict = 'fair' | 'rigged';
export type Phase = 'nightIntro' | 'case' | 'reveal' | 'nightCleared' | 'nightRestart' | 'done';

export interface CaseState {
  device: DeviceId;
  gaff: string;
  prior: Rate;
  /** True when a tip slip states the prior (otherwise the House's standing word: 1 in 2). */
  tip: boolean;
  toolAllowed: boolean;
  looks: number;
  hits: number;
  tool: null | { positive: boolean };
  stamp: null | Verdict;
}

export interface LogEntry {
  night: number;
  attempt: number;
  caseIndex: number;
  device: DeviceId;
  gaff: string;
  rigged: boolean;
  stamp: Verdict;
  looks: number;
  hits: number;
  usedTool: boolean;
  /** Stamped with no wick left. */
  dark: boolean;
}

export interface RunState {
  /** Absent for the campaign. 'graveyard': the endless shift (one candle, no restarts, no nights). */
  mode?: 'graveyard';
  seed: number;
  night: number;
  attempt: number;
  caseIndex: number;
  phase: Phase;
  wick: number;
  fingers: number;
  /** Night restarts over the whole run. */
  restarts: number;
  current: CaseState;
  log: LogEntry[];
}

export type Action = { type: 'look' } | { type: 'tool' } | { type: 'stamp'; verdict: Verdict } | { type: 'next' };

export type RunEvent =
  | { type: 'looked'; hit: boolean; cosmetic: number }
  | { type: 'toolRead'; positive: boolean }
  | { type: 'stamped'; verdict: Verdict; rigged: boolean; correct: boolean }
  | { type: 'fingerLost'; left: number }
  | { type: 'wickOut' }
  | { type: 'nightCleared'; night: number; wickLeft: number }
  | { type: 'nightRestart'; night: number }
  | { type: 'done' };

export interface NewRunOptions {
  /** Start at this night (1-based) with a full hand. For tests, the demo and night select. */
  night?: number;
  fingers?: number;
}

function freshCase(s: Pick<RunState, 'mode' | 'seed' | 'night'>, caseIndex: number): CaseState {
  const k = s.mode === 'graveyard' ? { ...shiftCase(s.seed, caseIndex), toolAllowed: true } : caseSpec(s.night, caseIndex);
  return {
    device: k.device,
    gaff: k.gaff,
    prior: { ...k.prior },
    tip: k.tip,
    toolAllowed: k.toolAllowed,
    looks: 0,
    hits: 0,
    tool: null,
    stamp: null,
  };
}

export function newRun(seed: number, opts: NewRunOptions = {}): RunState {
  const night = opts.night ?? 1;
  return {
    seed: seed >>> 0,
    night,
    attempt: 0,
    caseIndex: 0,
    phase: 'nightIntro',
    wick: nightSpec(night).budget,
    fingers: opts.fingers ?? START_FINGERS,
    restarts: 0,
    current: freshCase({ seed: seed >>> 0, night }, 0),
    log: [],
  };
}

/**
 * A Graveyard Shift: one candle of GRAVEYARD.candle, topped up by GRAVEYARD.topup after each correct
 * stamp, GRAVEYARD.fingers fingers and no restarts. It opens on its card ('nightIntro'), plays case
 * after case, and is 'done' once the last finger goes. `night` stays 1 and means nothing here.
 */
export function newShift(seed: number): RunState {
  const s: RunState = {
    mode: 'graveyard',
    seed: seed >>> 0,
    night: 1,
    attempt: 0,
    caseIndex: 0,
    phase: 'nightIntro',
    wick: GRAVEYARD.candle,
    fingers: GRAVEYARD.fingers,
    restarts: 0,
    current: undefined as unknown as CaseState,
    log: [],
  };
  s.current = freshCase(s, 0);
  return s;
}

/** Seed of the current case's generator. */
export function caseSeed(s: RunState): number {
  if (s.mode === 'graveyard') return shiftCaseSeed(s.seed, s.caseIndex);
  return seedFrom(s.seed, 'night', s.night, 'attempt', s.attempt, 'case', s.caseIndex);
}

/* The looks stream is read in order, one draw per round. Keep the generator between calls so a
   case costs O(looks), not O(looks^2). The cache is not part of the state: on a miss (a reloaded
   or cloned state) it is rebuilt by skipping the draws already used, which gives the same numbers. */
interface StreamCache {
  key: number;
  pos: number;
  rng: Rng;
}
const looksCache = new WeakMap<RunState, StreamCache>();

function nextLookDraw(s: RunState): number {
  const key = caseSeed(s);
  let c = looksCache.get(s);
  if (!c || c.key !== key || c.pos !== s.current.looks) {
    const rng = makeRng(key).fork('looks');
    for (let i = 0; i < s.current.looks; i++) rng.u();
    c = { key, pos: s.current.looks, rng };
    looksCache.set(s, c);
  }
  c.pos++;
  return c.rng.u();
}

/** True when the current case is rigged. For the reveal and for tests only: the UI must not read it before the stamp. */
export function isRigged(s: RunState): boolean {
  return makeRng(caseSeed(s)).fork('truth').u() < p(s.current.prior);
}

/** Probability of a hit per round at the current table, given its truth. For the reveal and tests only. */
export function trueRate(s: RunState): number {
  return hitRate(s.current.device, s.current.gaff, isRigged(s));
}

/**
 * Cosmetic detail of round i of the current case, consistent with whether it hit:
 *   coin   0 heads (the hit), 1 tails
 *   die    face 1..6; a hit is 6, a miss one of 1..5 uniformly
 *   cards  0..51, rank = i % 13 (0 ace .. 9 ten, 10 jack, 11 queen, 12 king), suit = floor(i / 13);
 *          a hit is one of the 16 tens and faces uniformly, a miss one of the other 36
 *   wheel  pocket 0..11; the House's pockets are 0, 1, 2
 *   drum   ball 0..19; yours are 0..4
 *   slots  three reels of 6 symbols, r0*36 + r1*6 + r2; a hit is three of a kind
 *   shell  pick*3 + pea, each 0..2; a hit means the pea is under the shell picked
 */
export function cosmeticFor(device: DeviceId, hit: boolean, rng: Rng): number {
  switch (device) {
    case 'coin':
      return hit ? 0 : 1;
    case 'die':
      return hit ? 6 : 1 + rng.int(5);
    case 'cards': {
      const suit = rng.int(4);
      const rank = hit ? 9 + rng.int(4) : rng.int(9);
      return suit * 13 + rank;
    }
    case 'wheel':
      return hit ? rng.int(3) : 3 + rng.int(9);
    case 'drum':
      return hit ? rng.int(5) : 5 + rng.int(15);
    case 'slots': {
      if (hit) {
        const s = rng.int(6);
        return s * 43; // s*36 + s*6 + s
      }
      for (;;) {
        const r = rng.int(216);
        const a = Math.floor(r / 36);
        const b = Math.floor(r / 6) % 6;
        const c = r % 6;
        if (!(a === b && b === c)) return r;
      }
    }
    case 'shell': {
      const pick = rng.int(3);
      const pea = hit ? pick : (pick + 1 + rng.int(2)) % 3;
      return pick * 3 + pea;
    }
  }
}

/** Cosmetic detail of round i (0-based) of the current case. Its hit must be the hit of round i. */
export function cosmeticAt(s: RunState, i: number, hit: boolean): number {
  return cosmeticFor(s.current.device, hit, makeRng(caseSeed(s)).fork('cosmetic').fork(i));
}

/** Outcomes of the first n rounds of the 10,000-round reveal (1 = hit), at the table's true rate. */
export function jarRounds(s: RunState, n = 10000): Uint8Array {
  const rng = makeRng(caseSeed(s)).fork('jar');
  const q = trueRate(s);
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) out[i] = rng.u() < q ? 1 : 0;
  return out;
}

/** Hits in n more rounds at the table's true rate, for the 10,000-round reveal. */
export function longRun(s: RunState, n = 10000): number {
  const r = jarRounds(s, n);
  let k = 0;
  for (let i = 0; i < n; i++) k += r[i] as number;
  return k;
}

/** What the player may do now. The UI greys out everything else. */
export function legal(s: RunState): { look: boolean; tool: boolean; stamp: boolean; next: boolean } {
  const inCase = s.phase === 'case' && s.current.stamp === null;
  const t = DEVICES[s.current.device].tool;
  return {
    look: inCase && s.wick >= WATCH_COST,
    tool: inCase && s.current.toolAllowed && s.current.tool === null && s.wick >= t.cost,
    stamp: inCase,
    next: s.phase !== 'case' && s.phase !== 'done',
  };
}

function enterCase(s: RunState, caseIndex: number): void {
  s.caseIndex = caseIndex;
  s.current = freshCase(s, caseIndex);
}

/** Applies one action. Mutates state. An illegal action (a look with no wick, a second tool use) returns []. */
export function apply(s: RunState, action: Action): RunEvent[] {
  const can = legal(s);
  const cur = s.current;
  switch (action.type) {
    case 'look': {
      if (!can.look) return [];
      const hit = nextLookDraw(s) < trueRate(s);
      const cosmetic = cosmeticAt(s, cur.looks, hit);
      cur.looks += 1;
      if (hit) cur.hits += 1;
      s.wick -= WATCH_COST;
      const ev: RunEvent[] = [{ type: 'looked', hit, cosmetic }];
      if (s.wick === 0) ev.push({ type: 'wickOut' });
      return ev;
    }
    case 'tool': {
      if (!can.tool) return [];
      const rigged = isRigged(s);
      const positive = makeRng(caseSeed(s)).fork('tool').u() < toolRate(cur.device, rigged);
      cur.tool = { positive };
      s.wick -= DEVICES[cur.device].tool.cost;
      const ev: RunEvent[] = [{ type: 'toolRead', positive }];
      if (s.wick === 0) ev.push({ type: 'wickOut' });
      return ev;
    }
    case 'stamp': {
      if (!can.stamp || (action.verdict !== 'fair' && action.verdict !== 'rigged')) return [];
      const rigged = isRigged(s);
      const correct = (action.verdict === 'rigged') === rigged;
      cur.stamp = action.verdict;
      s.log.push({
        night: s.night,
        attempt: s.attempt,
        caseIndex: s.caseIndex,
        device: cur.device,
        gaff: cur.gaff,
        rigged,
        stamp: action.verdict,
        looks: cur.looks,
        hits: cur.hits,
        usedTool: cur.tool !== null,
        dark: s.wick === 0,
      });
      s.phase = 'reveal';
      const ev: RunEvent[] = [{ type: 'stamped', verdict: action.verdict, rigged, correct }];
      if (!correct) {
        s.fingers -= 1;
        ev.push({ type: 'fingerLost', left: s.fingers });
      } else if (s.mode === 'graveyard') {
        // the shift's candle is topped up after each correct stamp, never past its full height
        s.wick = Math.min(GRAVEYARD.candle, s.wick + GRAVEYARD.topup);
      }
      return ev;
    }
    case 'next': {
      if (!can.next) return [];
      switch (s.phase) {
        case 'nightIntro':
          s.phase = 'case';
          return [];
        case 'reveal': {
          if (s.mode === 'graveyard') {
            // no restarts: the shift ends with the last finger
            if (s.fingers <= 0) {
              s.phase = 'done';
              return [{ type: 'done' }];
            }
            enterCase(s, s.caseIndex + 1);
            s.phase = 'case';
            return [];
          }
          if (s.fingers <= 0) {
            // Rule 7: the night restarts from its first case with two fingers, a full candle and new truths.
            s.attempt += 1;
            s.restarts += 1;
            s.fingers = RESTART_FINGERS;
            s.wick = nightSpec(s.night).budget;
            enterCase(s, 0);
            s.phase = 'nightRestart';
            return [{ type: 'nightRestart', night: s.night }];
          }
          if (s.caseIndex + 1 < nightSpec(s.night).cases.length) {
            enterCase(s, s.caseIndex + 1);
            s.phase = 'case';
            return [];
          }
          s.phase = 'nightCleared';
          return [{ type: 'nightCleared', night: s.night, wickLeft: s.wick }];
        }
        case 'nightRestart':
          s.phase = 'case';
          return [];
        case 'nightCleared': {
          if (s.night >= NIGHT_COUNT) {
            s.phase = 'done';
            return [{ type: 'done' }];
          }
          // Rule 9: wick not used is gone at dawn; each night has its own budget.
          s.night += 1;
          s.attempt = 0;
          s.wick = nightSpec(s.night).budget;
          enterCase(s, 0);
          s.phase = 'nightIntro';
          return [];
        }
        default:
          return [];
      }
    }
    default:
      return [];
  }
}

/** Correct stamps so far: marks struck off the debt. */
export function marks(s: RunState): number {
  return s.log.reduce((n, e) => n + (e.stamp === (e.rigged ? 'rigged' : 'fair') ? 1 : 0), 0);
}

/** A deep copy that shares nothing with the original (for saves and for what-if tests). */
export function cloneRun(s: RunState): RunState {
  return JSON.parse(JSON.stringify(s)) as RunState;
}

const PHASES: string[] = ['nightIntro', 'case', 'reveal', 'nightCleared', 'nightRestart', 'done'];

/** True when `x` has the shape of a RunState: used to reject a save that parses but is not usable. */
export function isRunState(x: unknown): x is RunState {
  if (!x || typeof x !== 'object') return false;
  const s = x as Partial<RunState>;
  return (
    (s.mode === undefined || s.mode === 'graveyard') &&
    typeof s.seed === 'number' &&
    typeof s.night === 'number' &&
    s.night >= 1 &&
    s.night <= NIGHT_COUNT &&
    typeof s.attempt === 'number' &&
    typeof s.caseIndex === 'number' &&
    typeof s.phase === 'string' &&
    PHASES.includes(s.phase) &&
    typeof s.wick === 'number' &&
    typeof s.fingers === 'number' &&
    typeof s.restarts === 'number' &&
    !!s.current &&
    typeof s.current.looks === 'number' &&
    typeof s.current.hits === 'number' &&
    s.current.device in DEVICES &&
    DEVICES[s.current.device].gaffs.some((g) => g.id === s.current!.gaff) &&
    !!s.current.prior &&
    typeof s.current.prior.num === 'number' &&
    typeof s.current.prior.den === 'number' &&
    Array.isArray(s.log)
  );
}
