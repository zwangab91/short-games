/* Scripted hands: turn one of the nine simulated players into per-step intents, so a policy can
   play the real table (with its timing) in Node or in the browser through window.__test. Used to
   measure the time per case (docs/games/01-house-edge.md section 6, "First-playthrough length"). */
import { decide, type PlayerId, type RunState, type Action } from '../rules';
import type { Rng } from '@short/kit';
import { canContinue, caseOpen, NO_INTENT, step, type Controller, type CtlEvent, type Intent } from './controller';

/** 'hold': keeps Watch held, so rounds run fast. 'tap': one press per round, at normal speed. */
export type Style = 'hold' | 'tap';

export interface Hands {
  id: PlayerId;
  style: Style;
  rng: Rng;
  /** The decision for the current evidence, so the policy's coin is tossed once per position. */
  memo: { key: string; action: Action } | null;
  tapDown: boolean;
}

export function makeHands(id: PlayerId, style: Style, rng: Rng): Hands {
  return { id, style, rng, memo: null, tapDown: false };
}

function key(s: RunState): string {
  const c = s.current;
  return `${s.night}/${s.attempt}/${s.caseIndex}/${c.looks}/${c.tool ? 1 : 0}`;
}

export function intentFor(c: Controller, h: Hands): Intent {
  const s = c.run;
  if (s.phase !== 'case') return canContinue(c) ? { ...NO_INTENT, next: true } : NO_INTENT;
  if (!caseOpen(c) || c.tool) return NO_INTENT;
  const k = key(s);
  if (!h.memo || h.memo.key !== k) h.memo = { key: k, action: decide(s, h.id, h.rng) };
  const a = h.memo.action;
  if (a.type === 'look') {
    if (h.style === 'hold') return { ...NO_INTENT, watch: true };
    // Tap: press once when the table is idle, release, wait for the round to finish.
    if (c.round) {
      h.tapDown = false;
      return NO_INTENT;
    }
    h.tapDown = !h.tapDown;
    return { ...NO_INTENT, watch: h.tapDown };
  }
  if (c.round) return NO_INTENT;
  if (a.type === 'tool') return { ...NO_INTENT, tool: true };
  if (a.type === 'stamp') return { ...NO_INTENT, stampHeld: a.verdict };
  return NO_INTENT;
}

export interface CaseTiming {
  night: number;
  attempt: number;
  caseIndex: number;
  /** Seconds from the case appearing to Continue after its reveal. */
  seconds: number;
  looks: number;
}

/**
 * Plays with scripted hands until `until` says stop (default: the end of the current night),
 * stepping the controller at 60 Hz. Returns the time each case took. `onStep` sees every step's events.
 */
export function playTimed(
  c: Controller,
  h: Hands,
  opts: { maxSteps?: number; until?: (c: Controller) => boolean; onStep?: (ev: CtlEvent[]) => void } = {},
): CaseTiming[] {
  // Default: play until the night that is (or is about to be) on the table is cleared.
  let sawCase = c.run.phase === 'case';
  const until = opts.until ?? ((x: Controller) => sawCase && (x.run.phase === 'nightCleared' || x.run.phase === 'done'));
  const max = opts.maxSteps ?? 60 * 60 * 60;
  const out: CaseTiming[] = [];
  let caseStart = c.run.phase === 'case' ? c.steps : -1;
  let looks = 0;
  for (let i = 0; i < max && !until(c); i++) {
    const was = { phase: c.run.phase, night: c.run.night, attempt: c.run.attempt, caseIndex: c.run.caseIndex };
    looks = c.run.current.looks;
    const ev = step(c, intentFor(c, h));
    opts.onStep?.(ev);
    if (was.phase === 'reveal' && c.run.phase !== 'reveal') {
      if (caseStart >= 0) out.push({ night: was.night, attempt: was.attempt, caseIndex: was.caseIndex, seconds: (c.steps - caseStart) / 60, looks });
      caseStart = -1;
    }
    if (was.phase !== 'case' && c.run.phase === 'case') {
      caseStart = c.steps;
      sawCase = true;
    }
  }
  return out;
}

export function median(xs: number[]): number {
  if (xs.length === 0) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? (s[m] as number) : ((s[m - 1] as number) + (s[m] as number)) / 2;
}
