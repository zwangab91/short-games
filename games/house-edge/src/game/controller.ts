/* The table's timing: what happens between the player's hands and the rules.

   Pure and step-counted (60 steps a second), no DOM and no clock, so tests and scripted players
   can drive it in Node and measure how long a case takes. It owns the durations in
   docs/games/01-house-edge.md section 6 (Feel). Outcomes come only from the rules reducer: a round's
   evidence is committed to the rules state (and so to the save) when the round starts, and only
   then animated. */
import { apply, legal, NIGHTS, type Action, type RunEvent, type RunState, type Verdict } from '../rules';

export const HZ = 60;

/** Durations in steps (1/60 s). */
export const TIMING = {
  /** One round at normal speed: 1.2 s, outcome readable in the last 0.4 s. */
  round: 72,
  /** Holding Watch this long switches to fast rounds. */
  fastHold: 24,
  /** Rounds per second while fast-watching. */
  fastRate: 9,
  /** The tool, once per case. */
  tool: 180,
  /** Hold the stamp this long to commit. Releasing early cancels. */
  stampHold: 36,
  /** Reveal: the truth is shown, then 10,000 rounds pour into the jar. */
  revealTruth: 24,
  revealJarStart: 60,
  revealJarEnd: 300,
  revealVerdict: 330,
  revealEnd: 390,
  /** After the first reveal, Continue skips to the end once this much has played. */
  revealSkipAfter: 120,
  /** A wrong stamp: cut to black. */
  fingerCut: 90,
  /** Night cards take input after this long. */
  card: 30,
} as const;

/** Fraction of a round after which its outcome is shown. */
export const LAND_AT = 2 / 3;

/** What the player's hands are doing this step, from any device. */
export interface Intent {
  /** Watch is held (device pressed, Space, pad A). */
  watch: boolean;
  /** Tool pressed this step. */
  tool: boolean;
  /** Choose a stamp this step (F / R, arrows, pad bumpers). */
  choose: Verdict | null;
  /** A stamp is held down: 'chosen' (Enter, pad Y) or a specific stamp (mouse or finger on it). */
  stampHeld: null | 'chosen' | Verdict;
  /** Continue pressed this step (cards and the reveal). */
  next: boolean;
}

export const NO_INTENT: Intent = { watch: false, tool: false, choose: null, stampHeld: null, next: false };

export interface Round {
  /** 0..1 through the round. */
  t: number;
  hit: boolean;
  cosmetic: number;
  /** Which look at this table this is (1 for the first). The view varies the motion by it, never the outcome. */
  index: number;
  fast: boolean;
  landed: boolean;
}

export interface Reveal {
  step: number;
  verdict: Verdict;
  rigged: boolean;
  correct: boolean;
  /** Steps until Continue is accepted. */
  length: number;
  skippable: boolean;
}

export type CtlEvent =
  | { type: 'rules'; action: Action; events: RunEvent[] }
  | { type: 'roundStart'; fast: boolean }
  | { type: 'roundLand'; hit: boolean; cosmetic: number }
  | { type: 'toolStart'; positive: boolean }
  | { type: 'toolDone'; positive: boolean }
  | { type: 'stampCharge'; verdict: Verdict }
  | { type: 'stampCancel' }
  | { type: 'revealTruth' }
  | { type: 'jarStart' }
  | { type: 'revealVerdict'; correct: boolean }
  | { type: 'fingerCut' }
  | { type: 'phase'; phase: RunState['phase'] };

export interface Controller {
  readonly run: RunState;
  /** Steps since the current phase (or case) began. */
  phaseStep: number;
  round: Round | null;
  /** Taps waiting for the round in progress to finish (at most one). */
  queued: number;
  watchHeld: number;
  /** The last outcome shown on the device. */
  last: null | { hit: boolean; cosmetic: number };
  /** The tally as shown: it lags the rules until a round's outcome lands. */
  shown: { looks: number; hits: number };
  tool: null | { t: number; positive: boolean };
  toolQueued: boolean;
  chosen: Verdict | null;
  /** Steps the stamp has been held. */
  charge: number;
  reveal: Reveal | null;
  /** True once the player has sat through one full reveal (later ones can be skipped). */
  seenReveal: boolean;
  /** Steps run in total. */
  steps: number;
}

export function createController(run: RunState, seenReveal = false): Controller {
  return {
    run,
    phaseStep: 0,
    round: null,
    queued: 0,
    watchHeld: 0,
    last: null,
    shown: { looks: run.current.looks, hits: run.current.hits },
    tool: null,
    toolQueued: false,
    chosen: null,
    charge: 0,
    reveal: null,
    seenReveal,
    steps: 0,
  };
}

/** True while the case accepts watching, the tool and the stamp. */
export function caseOpen(c: Controller): boolean {
  return c.run.phase === 'case' && c.run.current.stamp === null;
}

/** True when nothing is animating, so a stamp can land. */
export function idle(c: Controller): boolean {
  return c.round === null && c.tool === null;
}

/** True when Continue would be accepted now. */
export function canContinue(c: Controller): boolean {
  const ph = c.run.phase;
  if (ph === 'reveal') return !!c.reveal && c.reveal.step >= c.reveal.length;
  if (ph === 'nightIntro' || ph === 'nightRestart' || ph === 'nightCleared') return c.phaseStep >= TIMING.card;
  return false;
}

function rules(c: Controller, out: CtlEvent[], action: Action): RunEvent[] {
  const events = apply(c.run, action);
  out.push({ type: 'rules', action, events });
  return events;
}

function startRound(c: Controller, out: CtlEvent[], fast: boolean, t0: number): boolean {
  if (!legal(c.run).look) return false;
  const ev = rules(c, out, { type: 'look' });
  const looked = ev.find((e) => e.type === 'looked');
  if (!looked || looked.type !== 'looked') return false;
  c.round = { t: t0, hit: looked.hit, cosmetic: looked.cosmetic, index: c.run.current.looks, fast, landed: false };
  out.push({ type: 'roundStart', fast });
  return true;
}

function land(c: Controller, out: CtlEvent[], r: Round): void {
  if (r.landed) return;
  r.landed = true;
  c.shown.looks += 1;
  if (r.hit) c.shown.hits += 1;
  c.last = { hit: r.hit, cosmetic: r.cosmetic };
  out.push({ type: 'roundLand', hit: r.hit, cosmetic: r.cosmetic });
}

function enterPhase(c: Controller, out: CtlEvent[]): void {
  c.phaseStep = 0;
  c.round = null;
  c.queued = 0;
  c.tool = null;
  c.toolQueued = false;
  c.chosen = null;
  c.charge = 0;
  c.reveal = null;
  c.last = null;
  c.shown = { looks: c.run.current.looks, hits: c.run.current.hits };
  out.push({ type: 'phase', phase: c.run.phase });
}

function revealLength(r: Reveal): number {
  return TIMING.revealEnd + (r.correct ? 0 : TIMING.fingerCut);
}

/** Advance one step. Returns what happened, for the view, the HUD, sound and the save. */
export function step(c: Controller, intent: Intent): CtlEvent[] {
  const out: CtlEvent[] = [];
  c.steps += 1;
  c.phaseStep += 1;
  const ph = c.run.phase;

  if (ph === 'case') {
    stepCase(c, intent, out);
  } else if (ph === 'reveal') {
    stepReveal(c, intent, out);
  } else if (ph === 'nightIntro' || ph === 'nightRestart' || ph === 'nightCleared') {
    if (intent.next && canContinue(c)) {
      rules(c, out, { type: 'next' });
      enterPhase(c, out);
    }
  }
  return out;
}

function stepCase(c: Controller, intent: Intent, out: CtlEvent[]): void {
  const open = caseOpen(c);
  c.watchHeld = intent.watch ? c.watchHeld + 1 : 0;
  const pressed = c.watchHeld === 1;
  const fastNow = c.watchHeld >= TIMING.fastHold;

  // The tool animation blocks everything else on the table.
  if (c.tool) {
    c.tool.t += 1 / TIMING.tool;
    if (c.tool.t >= 1) {
      out.push({ type: 'toolDone', positive: c.tool.positive });
      c.tool = null;
    }
    return;
  }

  // A round in progress.
  if (c.round) {
    const r = c.round;
    if (fastNow) r.fast = true;
    r.t += r.fast ? TIMING.fastRate / HZ : 1 / TIMING.round;
    if (r.t >= LAND_AT) land(c, out, r);
    if (pressed) c.queued = Math.min(1, c.queued + 1);
    if (r.t >= 1) {
      const carry = r.fast ? r.t - 1 : 0;
      c.round = null;
      // Back to back while held, or one more for a queued tap.
      if (open && fastNow && !c.toolQueued) {
        startRound(c, out, true, carry);
      } else if (open && c.queued > 0 && !c.toolQueued) {
        c.queued -= 1;
        startRound(c, out, false, 0);
      }
    }
    if (c.round) return;
  } else if (open && (pressed || fastNow) && !c.toolQueued) {
    startRound(c, out, fastNow, 0);
    if (c.round) return;
  }

  if (!open) return;

  // The tool: waits for a round in progress.
  if (intent.tool && legal(c.run).tool) c.toolQueued = true;
  if (c.toolQueued && idle(c)) {
    c.toolQueued = false;
    if (legal(c.run).tool) {
      const ev = rules(c, out, { type: 'tool' });
      const read = ev.find((e) => e.type === 'toolRead');
      if (read && read.type === 'toolRead') {
        c.tool = { t: 0, positive: read.positive };
        c.queued = 0;
        out.push({ type: 'toolStart', positive: read.positive });
        return;
      }
    }
  }

  // Choosing and holding the stamp.
  if (intent.choose) c.chosen = intent.choose;
  let holding = false;
  if (intent.stampHeld === 'chosen') holding = c.chosen !== null;
  else if (intent.stampHeld) {
    if (c.chosen !== intent.stampHeld) c.charge = 0;
    c.chosen = intent.stampHeld;
    holding = true;
  }
  if (holding && c.chosen && idle(c) && !intent.watch) {
    if (c.charge === 0) out.push({ type: 'stampCharge', verdict: c.chosen });
    c.charge += 1;
    if (c.charge >= TIMING.stampHold) {
      const verdict = c.chosen;
      const ev = rules(c, out, { type: 'stamp', verdict });
      const st = ev.find((e) => e.type === 'stamped');
      if (st && st.type === 'stamped') {
        c.charge = 0;
        c.phaseStep = 0;
        c.reveal = { step: 0, verdict, rigged: st.rigged, correct: st.correct, length: 0, skippable: c.seenReveal, };
        c.reveal.length = revealLength(c.reveal);
        out.push({ type: 'phase', phase: c.run.phase });
      }
    }
  } else if (c.charge > 0) {
    c.charge = 0;
    out.push({ type: 'stampCancel' });
  }
}

function stepReveal(c: Controller, intent: Intent, out: CtlEvent[]): void {
  const r = c.reveal;
  if (!r) {
    // Resumed from a save in the reveal phase: show the end of it.
    const last = c.run.log[c.run.log.length - 1];
    if (!last) return;
    const correct = last.stamp === (last.rigged ? 'rigged' : 'fair');
    c.reveal = { step: 0, verdict: last.stamp, rigged: last.rigged, correct, length: 0, skippable: true };
    c.reveal.length = revealLength(c.reveal);
    c.reveal.step = c.reveal.length;
    return;
  }
  const before = r.step;
  r.step += 1;
  if (intent.next && r.skippable && r.step >= TIMING.revealSkipAfter && r.step < r.length) {
    // Skip to the end, but a lost finger still gets its cut to black.
    r.step = r.correct ? r.length : Math.max(r.step, TIMING.revealEnd);
    intent = { ...intent, next: false };
  }
  const crossed = (at: number) => before < at && r.step >= at;
  if (crossed(TIMING.revealTruth)) out.push({ type: 'revealTruth' });
  if (crossed(TIMING.revealJarStart)) out.push({ type: 'jarStart' });
  if (crossed(TIMING.revealVerdict)) out.push({ type: 'revealVerdict', correct: r.correct });
  if (!r.correct && crossed(TIMING.revealEnd)) out.push({ type: 'fingerCut' });
  if (r.step >= r.length) {
    c.seenReveal = true;
    if (intent.next) {
      rules(c, out, { type: 'next' });
      enterPhase(c, out);
    }
  }
}

/** Night card details for the HUD. */
export function nightInfo(c: Controller): { night: number; cases: number; budget: number } {
  const n = NIGHTS[c.run.night - 1]!;
  return { night: n.night, cases: n.cases.length, budget: n.budget };
}
