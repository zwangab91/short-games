/* The DOM over the canvas: papers (placard, charge sheet, tip slip), the candle and hand counts,
   the tool card, the two stamps, the chalk-line labels, night cards, the reveal and the cut to
   black. All readable text is DOM so it stays sharp at the low render resolution and on phones. */
import type { Translate } from '@short/kit';
import { DEVICES, GRAVEYARD, NIGHTS, RESTART_FINGERS, WATCH_COST, chalkLines, explain, gaffOf, legal, liveLine, marks, p, type Verdict } from '../rules';
import { NIGHTS_AFTER_DEMO } from '../game/demo';
import { TIMING, canContinue, caseOpen, type Controller } from '../game/controller';
import type { ScreenPoint } from '../view/room';
import { chargeSheet, explanation, fmtRate, num, placard, tipSlip, toolCard, toolReading } from './text';
import { drawJar } from './jar';

export type InputDevice = 'keyboard' | 'mouse' | 'gamepad' | 'touch';

export interface HudHandlers {
  stampDown(v: Verdict): void;
  stampUp(v: Verdict): void;
  tool(): void;
  next(): void;
  /** Demo cut: open the store page. */
  wishlist(): void;
  /** Start a new run (the demo's last card). */
  again(): void;
  /** Leave for the title screen (the end of a Graveyard Shift). */
  toTitle(): void;
}

/** What the HUD needs to know about a Graveyard Shift that the rules do not. */
export interface ShiftInfo {
  /** The day (YYYY-MM-DD, UTC) of a daily shift, or null for a practice shift. */
  day: string | null;
  /** Most tables cleared in one shift before this one ended. */
  best: number;
  /** The platform took this shift's score for the day's board. */
  sent: boolean;
}

export interface TitleOptions {
  canContinue: boolean;
  night: number;
  onBegin(): void;
  onContinue(): void;
  /** The Graveyard Shift button; absent in the demo cut. `resume` is tables cleared in a shift in progress. */
  shift?: { resume: number | null; best: number; onShift(): void };
}

export interface HudExtras {
  device: InputDevice;
  liveOdds: boolean;
  /** The demo cut has reached its end: show the wishlist card instead of the next night. */
  demoOver?: boolean;
  /** During a Graveyard Shift. */
  shift?: ShiftInfo;
  labels: { honest: ScreenPoint; crooked: ScreenPoint; stack: ScreenPoint; device: ScreenPoint; candle: ScreenPoint };
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent: HTMLElement, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  parent.appendChild(e);
  return e;
}

/** Sets text only when it changed, so the DOM is not rewritten every frame. */
function setText(e: HTMLElement, s: string): void {
  if (e.textContent !== s) e.textContent = s;
}
function show(e: HTMLElement, on: boolean): void {
  const v = on ? '' : 'none';
  if (e.style.display !== v) e.style.display = v;
}
function cls(e: HTMLElement, name: string, on: boolean): void {
  if (e.classList.contains(name) !== on) e.classList.toggle(name, on);
}

export interface Hud {
  update(c: Controller, x: HudExtras): void;
  showTitle(opts: TitleOptions): void;
  hideTitle(): void;
}

export function createHud(root: HTMLElement, t: Translate, h: HudHandlers): Hud {
  // ---- papers
  const papers = el('div', 'papers', root);
  const placardEl = el('div', 'paper placard', papers);
  const chargeEl = el('div', 'paper charge', papers);
  const tipEl = el('div', 'paper tip', papers);

  // ---- status
  const status = el('div', 'status', root);
  const nightEl = el('div', 'st-night', status);
  const wickEl = el('div', 'st-wick', status);
  const fingersEl = el('div', 'st-fingers', status);
  const marksEl = el('div', 'st-marks', status);

  // ---- tally labels
  const honestLbl = el('div', 'chalk-label honest', root);
  const crookedLbl = el('div', 'chalk-label crooked', root);
  const countLbl = el('div', 'tally-count', root);
  const liveEl = el('div', 'live', root);
  const toolRead = el('div', 'toolread', root);

  // ---- prompt, tool, stamps
  const prompt = el('div', 'prompt', root);
  const toolBtn = el('button', 'toolcard', root);
  const toolName = el('div', 'tc-name', toolBtn);
  const toolCost = el('div', 'tc-cost', toolBtn);
  const toolBody = el('div', 'tc-body', toolBtn);
  toolBtn.addEventListener('click', (e) => {
    e.preventDefault();
    h.tool();
  });
  const stamps = el('div', 'stamps', root);
  const stampBtn: Record<Verdict, HTMLButtonElement> = {
    fair: el('button', 'stamp fair', stamps),
    rigged: el('button', 'stamp rigged', stamps),
  };
  for (const v of ['fair', 'rigged'] as Verdict[]) {
    const b = stampBtn[v];
    el('span', 'stamp-face', b, t(`stamp.${v}`));
    el('i', 'stamp-ring', b);
    let held = false;
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      b.setPointerCapture?.(e.pointerId);
      held = true;
      h.stampDown(v);
    });
    const up = () => {
      if (!held) return;
      held = false;
      h.stampUp(v);
    };
    b.addEventListener('pointerup', up);
    b.addEventListener('pointercancel', up);
    b.addEventListener('lostpointercapture', up);
    b.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  // ---- night cards
  const card = el('div', 'overlay card', root);
  const cardKicker = el('div', 'card-kicker', card);
  const cardTitle = el('div', 'card-title', card);
  const cardBody = el('div', 'card-body', card);
  const cardSub = el('div', 'card-sub', card);
  const cardBtn = el('button', 'card-btn', card);
  cardBtn.addEventListener('click', () => (demoEnd ? h.wishlist() : h.next()));
  const cardBtn2 = el('button', 'card-btn ghost', card);
  // the second button: "again" on the demo's last card, "back to the title" when a shift ends
  cardBtn2.addEventListener('click', () => (demoEnd ? h.again() : h.toTitle()));
  show(cardBtn2, false);
  let demoEnd = false;
  card.addEventListener('click', (e) => {
    if (e.target === card) h.next();
  });

  // ---- reveal
  const reveal = el('div', 'overlay reveal', root);
  const rvTruth = el('div', 'rv-truth', reveal);
  const rvJar = el('canvas', 'rv-jar', reveal);
  const rvCount = el('div', 'rv-count', reveal);
  const rvVerdict = el('div', 'rv-verdict', reveal);
  const rvExplain = el('div', 'rv-explain', reveal);
  const rvBtn = el('button', 'rv-btn', reveal);
  rvBtn.addEventListener('click', () => h.next());

  // ---- cut to black, and the dark
  const black = el('div', 'black', root);
  el('div', 'black-line', black, t('cut.finger'));
  const wickOut = el('div', 'wickout', root, t('wick.out'));

  // ---- title (the pause menu is the kit's, mounted in main.ts)
  const title = el('div', 'overlay title', root);
  show(title, false);
  // while the title is up, nothing of the table shows through it
  let titleOn = false;

  let jarKey = '';
  let jarData: Uint8Array | null = null;
  let jarFor = '';
  let wickOutAt = -1;

  function update(c: Controller, x: HudExtras): void {
    const s = c.run;
    const cur = s.current;
    const night = NIGHTS[s.night - 1]!;
    const gy = s.mode === 'graveyard';
    const candle = gy ? GRAVEYARD.candle : night.budget;
    const inTable = s.phase === 'case' || s.phase === 'reveal';
    const dev = DEVICES[cur.device];

    // papers
    show(papers, inTable);
    setText(placardEl, placard(t, cur.device));
    setText(chargeEl, chargeSheet(t, cur.device, cur.gaff));
    setText(tipEl, tipSlip(t, cur.prior, cur.tip));
    cls(tipEl, 'none', !cur.tip);
    cls(papers, 'dim', s.wick === 0 && s.phase === 'case');

    // status
    show(status, !titleOn && s.phase !== 'done');
    setText(nightEl, gy ? t('hud.shift', { case: s.caseIndex + 1 }) : t('hud.night', { night: s.night, case: s.caseIndex + 1, cases: night.cases.length }));
    setText(wickEl, t('hud.wick', { wick: num(s.wick) }));
    setText(fingersEl, t('hud.fingers', { n: s.fingers }));
    setText(marksEl, t('hud.marks', { n: marks(s) }));
    cls(wickEl, 'low', s.wick / candle < 0.15);

    // tally labels follow the chalk lines on screen
    const lines = chalkLines(cur.device, cur.gaff, c.shown.looks);
    /** `away`: when the label has to be pushed back from the right edge it would sit on its own chalk
        line's end, so it also steps a line's height this way (-1 up, +1 down), away from the other label. */
    const placeLabel = (e: HTMLElement, pt: ScreenPoint, txt: string, on: boolean, away = 0) => {
      show(e, on && pt.visible);
      setText(e, txt);
      // keep the whole label on screen when the camera leans in (it would run off the right edge)
      const maxX = root.clientWidth - e.offsetWidth - 6;
      const px = Math.max(6, Math.min(pt.x, maxX));
      const py = pt.y + (pt.x > maxX ? away * 1.1 * (e.offsetHeight || 14) : 0);
      e.style.transform = `translate(${Math.round(px)}px, ${Math.round(py)}px)`;
    };
    const tallyOn = inTable && c.shown.looks > 0;
    // when the two lines sit close together (the first few looks) their labels would overlap: spread them
    const gap = 1.25 * (honestLbl.offsetHeight || 14);
    let hy = x.labels.honest.y;
    let cy = x.labels.crooked.y;
    const crookedAbove = cy < hy || (cy === hy && lines.crooked >= lines.honest);
    if (Math.abs(hy - cy) < gap) {
      const mid = (hy + cy) / 2;
      cy = mid + (crookedAbove ? -gap / 2 : gap / 2);
      hy = mid + (crookedAbove ? gap / 2 : -gap / 2);
    }
    placeLabel(honestLbl, { ...x.labels.honest, y: hy }, `${t('chalk.honest')} ${lines.honest.toFixed(1)}`, tallyOn, crookedAbove ? 1 : -1);
    placeLabel(crookedLbl, { ...x.labels.crooked, y: cy }, `${t('chalk.crooked')} ${lines.crooked.toFixed(1)}`, tallyOn, crookedAbove ? -1 : 1);
    placeLabel(countLbl, x.labels.stack, t('tally.count', { looks: num(c.shown.looks), hits: num(c.shown.hits), noun: t(`device.${cur.device}.hits`) }), inTable);

    // live odds (accessibility option, off by default)
    const live = x.liveOdds && s.phase === 'case' ? liveLine(cur.device, cur.gaff, c.shown.looks, c.shown.hits) : null;
    show(liveEl, !!live);
    if (live) setText(liveEl, explanation(t, live));

    // tool card
    const open = caseOpen(c);
    const can = legal(s);
    show(toolBtn, s.phase === 'case');
    if (cur.toolAllowed) {
      const tc = toolCard(t, cur.device, cur.gaff);
      setText(toolName, `${tc.name} · ${t('tool.key')}`);
      setText(toolCost, cur.tool ? t('tool.used') : tc.cost);
      setText(toolBody, tc.body);
    } else {
      setText(toolName, '');
      setText(toolCost, '');
      setText(toolBody, t('tool.absent'));
    }
    toolBtn.disabled = !can.tool || c.round !== null;
    cls(toolBtn, 'used', !!cur.tool);
    const showRead = !!cur.tool && (c.tool === null || c.tool.t >= 0.6) && inTable;
    show(toolRead, showRead);
    if (cur.tool) setText(toolRead, toolReading(t, cur.device, cur.tool.positive));
    cls(toolRead, 'positive', !!cur.tool?.positive);

    // stamps
    show(stamps, s.phase === 'case');
    for (const v of ['fair', 'rigged'] as Verdict[]) {
      const b = stampBtn[v];
      cls(b, 'chosen', c.chosen === v);
      b.disabled = !open;
      const charge = c.chosen === v ? Math.min(1, c.charge / TIMING.stampHold) : 0;
      b.style.setProperty('--charge', charge.toFixed(3));
    }

    // prompt
    let pr = '';
    if (s.phase === 'case' && open) {
      if (s.wick < WATCH_COST) pr = t('prompt.dark');
      else if (c.shown.looks < 3 && !c.chosen) pr = t(`prompt.watch.${x.device}`, { cost: WATCH_COST });
      else pr = t(`prompt.stamp.${x.device}`);
    }
    show(prompt, pr !== '');
    setText(prompt, pr);

    // the candle dies
    if (s.wick === 0 && s.phase === 'case') {
      if (wickOutAt < 0) wickOutAt = c.steps;
    } else wickOutAt = -1;
    show(wickOut, wickOutAt >= 0 && c.steps - wickOutAt < 150);

    // night cards
    const cardOn = !titleOn && (s.phase === 'nightIntro' || s.phase === 'nightRestart' || s.phase === 'nightCleared' || s.phase === 'done');
    show(card, cardOn);
    if (cardOn) {
      const sh = x.shift ?? { day: null, best: 0, sent: false };
      const kicker = sh.day ? t('shift.kicker.daily', { date: sh.day }) : t('shift.kicker.practice');
      if (gy && s.phase === 'nightIntro') {
        setText(cardKicker, kicker);
        setText(cardTitle, t('shift.title'));
        setText(cardBody, t('shift.body', { topup: num(GRAVEYARD.topup) }));
        setText(cardSub, t(sh.day ? 'shift.sub.daily' : 'shift.sub.practice', { fingers: GRAVEYARD.fingers, wick: num(GRAVEYARD.candle) }));
        setText(cardBtn, t('night.begin'));
      } else if (gy) {
        // the shift is over: the score, the best, and whether the day's board took it
        const n = marks(s);
        setText(cardKicker, kicker);
        setText(cardTitle, t('shift.done.title', { n }));
        setText(cardBody, t('shift.done.body'));
        const best = n > sh.best ? t('shift.done.newBest') : t('shift.done.best', { best: sh.best });
        setText(cardSub, sh.sent ? `${best} ${t('shift.done.board')}` : best);
        setText(cardBtn, t('shift.again'));
        setText(cardBtn2, t('shift.toTitle'));
      } else if (s.phase === 'nightIntro') {
        setText(cardKicker, t('night.label', { n: s.night }));
        setText(cardTitle, t(`night.${night.id}.title`));
        setText(cardBody, t(`night.${night.id}.teaches`));
        setText(cardSub, t('night.tables', { cases: night.cases.length, wick: num(night.budget) }));
        setText(cardBtn, t('night.begin'));
      } else if (s.phase === 'nightRestart') {
        setText(cardKicker, t('night.label', { n: s.night }));
        setText(cardTitle, t('night.restart.title', { n: RESTART_FINGERS }));
        setText(cardBody, t('night.restart.body', { n: s.night }));
        setText(cardSub, '');
        setText(cardBtn, t('night.begin'));
      } else if (x.demoOver) {
        setText(cardKicker, t('demo.end.kicker'));
        setText(cardTitle, t('demo.end.title'));
        setText(cardBody, t('demo.end.body', { n: NIGHTS_AFTER_DEMO }));
        setText(cardSub, t('night.cleared.body', { n: s.night, wick: num(s.wick) }));
        setText(cardBtn, t('demo.end.wishlist'));
        setText(cardBtn2, t('demo.end.again'));
      } else if (s.phase === 'nightCleared') {
        setText(cardKicker, t('night.label', { n: s.night }));
        setText(cardTitle, t('night.cleared.title'));
        setText(cardBody, t('night.cleared.body', { n: s.night, wick: num(s.wick) }));
        setText(cardSub, '');
        setText(cardBtn, t('night.cleared.next'));
      } else {
        // two endings: the House never had to sew you back together, or it did
        const ending = s.restarts === 0 ? 'clean' : 'sewn';
        setText(cardKicker, t('done.kicker'));
        setText(cardTitle, t(`done.${ending}.title`));
        setText(cardBody, t(`done.${ending}.body`));
        setText(cardSub, t('done.ledger', { cases: s.log.length, right: marks(s), fingers: s.fingers, restarts: s.restarts }));
        setText(cardBtn, t('done.again'));
      }
      demoEnd = !!x.demoOver;
      show(cardBtn2, demoEnd || (gy && s.phase === 'done'));
      cardBtn.disabled = s.phase !== 'done' && !demoEnd && !canContinue(c);
    }

    // reveal
    const rv = c.reveal;
    show(reveal, s.phase === 'reveal' && !!rv);
    if (s.phase === 'reveal' && rv) {
      const g = gaffOf(cur.device, cur.gaff);
      setText(rvTruth, rv.step >= TIMING.revealTruth ? (rv.rigged ? t('reveal.rigged', { gaff: t(`gaff.${cur.device}.${cur.gaff}.name`) }) : t('reveal.fair')) : '');
      cls(rvTruth, 'rigged', rv.rigged);
      const key = `${s.seed}/${s.night}/${s.attempt}/${s.caseIndex}`;
      if (jarFor !== key) {
        jarFor = key;
        jarData = null;
      }
      const jarT = Math.max(0, Math.min(1, (rv.step - TIMING.revealJarStart) / (TIMING.revealJarEnd - TIMING.revealJarStart)));
      const jk = `${key}/${jarT.toFixed(3)}/${rvJar.clientWidth}`;
      if (jk !== jarKey) {
        jarKey = jk;
        jarData = drawJar(rvJar, s, jarData, jarT, {
          posted: p(dev.posted),
          gaff: p(g.rate),
          postedLabel: t('reveal.posted', { rate: fmtRate(t, dev.posted, cur.device) }),
          gaffLabel: t('reveal.gaffLine', { gaff: t(`gaff.${cur.device}.${cur.gaff}.table`), rate: fmtRate(t, g.rate, cur.device) }),
        });
      }
      const n = jarT > 0 ? Math.round(Math.pow(10, 4 * jarT)) : 0;
      let k = 0;
      if (jarData) for (let i = 0; i < n; i++) k += jarData[i] as number;
      setText(rvCount, n > 0 ? t('reveal.jar', { n: num(n), k: num(k), noun: t(`device.${cur.device}.hits`) }) : '');
      const verdictOn = rv.step >= TIMING.revealVerdict;
      setText(rvVerdict, verdictOn ? t(rv.correct ? 'reveal.right' : 'reveal.wrong') : '');
      cls(rvVerdict, 'wrong', !rv.correct);
      setText(rvExplain, verdictOn ? explanation(t, explain(cur.device, cur.gaff, rv.rigged, rv.verdict, cur.looks, cur.hits)) : '');
      const done = rv.step >= rv.length;
      const canSkip = rv.skippable && rv.step >= TIMING.revealSkipAfter;
      setText(rvBtn, done ? t('reveal.continue') : t('reveal.skip'));
      rvBtn.disabled = !(done || canSkip);
      show(rvBtn, done || rv.skippable);
      const cut = !rv.correct && rv.step >= TIMING.revealEnd && rv.step < TIMING.revealEnd + TIMING.fingerCut;
      show(black, cut);
    } else show(black, false);
    cls(root, 'dark', s.wick === 0 && s.phase === 'case');
  }

  function showTitle(o: TitleOptions): void {
    title.replaceChildren();
    el('div', 'card-title big', title, t('title.name'));
    el('div', 'card-body', title, t('title.tagline'));
    if (o.canContinue) {
      const b = el('button', 'card-btn', title, t('title.continue', { night: o.night }));
      b.addEventListener('click', o.onContinue);
      const n = el('button', 'card-btn ghost', title, t('title.newRun'));
      n.addEventListener('click', o.onBegin);
    } else {
      const b = el('button', 'card-btn', title, t('title.begin'));
      b.addEventListener('click', o.onBegin);
    }
    if (o.shift) {
      const sh = o.shift;
      const g = el('button', 'card-btn ghost', title, sh.resume !== null ? t('title.shiftResume', { n: sh.resume }) : t('title.shift'));
      g.addEventListener('click', sh.onShift);
      if (sh.best > 0) el('div', 'card-sub', title, t('title.shiftBest', { n: sh.best }));
    }
    el('div', 'card-sub', title, t('title.controls'));
    titleOn = true;
    // nothing of the table (papers, stamps, labels) shows through or can be pressed under the title
    cls(root, 'titleup', true);
    show(title, true);
  }

  return {
    update,
    showTitle,
    hideTitle: () => {
      titleOn = false;
      cls(root, 'titleup', false);
      show(title, false);
    },
  };
}
