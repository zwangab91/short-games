import {
  createAudio,
  createInput,
  createLoop,
  createReelPlayer,
  createSave,
  createSettings,
  createStrings,
  getPlatform,
  kitStrings,
  makeRng,
  mountPauseMenu,
  seedFrom,
  selectReel,
  type ReelInfo,
  type Settings,
  type StringTable,
} from '@short/kit';
import table from '../content/strings.en.json';
import { GRAVEYARD, NIGHTS, cloneRun, dailySeed, marks, newRun, newShift, playNight, playShift, PLAYERS, type PlayerId, type RunState, type Verdict } from './rules';
import { earned, type AchievementId } from './game/achievements';
import { saveSpec, type SaveData } from './game/save';
import { DEMO_LAST_NIGHT, demoOver } from './game/demo';
import { REELS, reelRun } from './reels';
import { createController, step, TIMING, type Controller, type CtlEvent, type Intent } from './game/controller';
import { makeHands, median, playTimed, type Style } from './game/drive';
import { createRoom } from './view/room';
import { createHud, type InputDevice, type TitleOptions } from './ui/hud';
import { createSoundscape, defineSounds } from './view/sound';

/* URL switches every game supports:
     ?seed=123   fixed seed for a new run (otherwise picked at start-up, or the saved run continues)
     ?test=1     do not start the frame loop; a test drives the game through window.__test
     ?night=N    start a new run at night N (for testing a later night)
     ?day=YYYY-MM-DD   pretend today is this day (UTC) for the Graveyard Shift's daily seed (tests) */
const params = new URLSearchParams(location.search);
const testMode = params.has('test');
const seedParam = params.has('seed') ? Number(params.get('seed')) >>> 0 : null;
/** ?reel=<name> plays a reel from src/reels.ts (with test=1, frame by frame for tools/reel.cjs). */
const reel = selectReel(REELS, location.search);
/** The demo cut: built with VITE_DEMO=1, or ?demo=1. */
const demo = (import.meta as unknown as { env: Record<string, string | undefined> }).env.VITE_DEMO === '1' || params.get('demo') === '1';
const nightParam = params.has('night') ? Math.max(1, Math.min(NIGHTS.length, Number(params.get('night')) | 0)) : null;
const dayParam = /^\d{4}-\d{2}-\d{2}$/.test(params.get('day') ?? '') ? params.get('day')! : null;

const platform = getPlatform({ game: 'house-edge' });
// One t() for the game's lines and the kit's pause menu (keys kit.*); the game's table may override a kit line.
const t = createStrings({ ...kitStrings, ...(table as StringTable) }, (key) => console.error('missing string: ' + key));
const settings = await createSettings(platform, 'house-edge');

const store = createSave<SaveData>(platform.kv, saveSpec);

const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
const uiRoot = document.querySelector<HTMLDivElement>('#ui')!;
const room = createRoom(canvas);

/* Controls (docs/games/01-house-edge.md section 6). Mouse and touch on the canvas are one action,
   `point`; it watches only when the press began on the device. The stamps, the tool card and the
   card buttons are DOM buttons: they set `dom` below. */
type Action = 'watch' | 'point' | 'next' | 'tool' | 'fair' | 'rigged' | 'stamp';
const input = createInput<Action>(
  canvas,
  {
    watch: { keys: ['Space'], pad: ['a'] },
    point: { mouse: [0], touch: true },
    next: { keys: ['Space', 'Enter', 'NumpadEnter'], pad: ['a'] },
    tool: { keys: ['KeyT'], pad: ['x'] },
    fair: { keys: ['KeyF', 'ArrowLeft'], pad: ['lb', 'left'] },
    rigged: { keys: ['KeyR', 'ArrowRight'], pad: ['rb', 'right'] },
    stamp: { keys: ['Enter', 'NumpadEnter'], pad: ['y'] },
  },
  1 / 60,
);
const dom = { stampFair: false, stampRigged: false };
const audio = createAudio();
defineSounds(audio);
const sound = createSoundscape(audio);
let onDevice = false;

let ctl: Controller = createController(newRun(seedParam ?? 1));
let mode: 'title' | 'play' = 'title';
let paused = false;
let liveOdds = false;
let liveOddsUsed = false;
/** Achievements unlocked this session (the platform keeps the real record). */
const unlocked = new Set<AchievementId>();
let pendingTool = false;
let pendingNext = false;
const latch = { watch: false, stamp: false };
let lastDevice: InputDevice = 'mouse';
/** The finished tool stays on the table until the next round starts (tool props hide the device's subject). */
let toolHeldAtLooks = -1;

/* Two save slots: the campaign run and a Graveyard Shift. Whichever is on the table is ctl.run (the
   same object); the other waits here. A shift never writes the campaign slot. */
const slots: { run: RunState | null; shift: RunState | null } = { run: null, shift: null };
/** The day's leaderboard the shift in its slot counts for, or null (practice). */
let shiftBoard: string | null = null;
/** The last day (UTC) whose daily shift was started: each day's shift is played once. */
let dailyTaken: string | null = null;
let shiftBest = 0;
/** shiftBest when the shift on the table began (the end card says whether it was beaten). */
let bestBefore = 0;
/** The shift on the table has ended and been scored. */
let settled = false;
/** The platform took the ended shift's score. */
let sent = false;

// ---- saving: after every rules action, one write at a time
let saving: Promise<void> = Promise.resolve();
let dirty = false;
function persist(): void {
  dirty = false;
  if (reel) return; // a reel never touches the player's save
  if (mode === 'play') slots[ctl.run.mode === 'graveyard' ? 'shift' : 'run'] = ctl.run;
  const data: SaveData = {
    run: slots.run && cloneRun(slots.run),
    shift: slots.shift && cloneRun(slots.shift),
    seenReveal: ctl.seenReveal,
    liveOdds,
    liveOddsUsed,
    shiftBoard,
    dailyTaken,
    shiftBest,
  };
  saving = saving.then(() => store.save(data)).catch((e) => console.warn('save failed', e));
}

function checkAchievements(): void {
  if (reel) return;
  for (const a of earned(ctl.run, { liveOddsUsed })) {
    if (unlocked.has(a)) continue;
    unlocked.add(a);
    platform.unlock(a);
  }
}

/** A shift has just ended: keep the best, and send the score to the day's board (once). */
function settleShift(): void {
  const s = ctl.run;
  if (s.mode !== 'graveyard' || s.phase !== 'done' || settled || reel) return;
  settled = true;
  dirty = true;
  const n = marks(s);
  shiftBest = Math.max(shiftBest, n);
  if (shiftBoard) {
    const run = s;
    void platform.submitScore(shiftBoard, n).then((ok) => {
      if (ctl.run === run) sent = ok;
    });
  }
}

function handle(events: CtlEvent[]): void {
  sound.events(events);
  for (const e of events) {
    if (e.type === 'toolDone') toolHeldAtLooks = ctl.shown.looks;
    if (e.type === 'rules') {
      dirty = true;
      checkAchievements();
      settleShift();
    }
    if (e.type === 'phase') {
      latch.watch = true;
      latch.stamp = true;
    }
  }
}

// ---- the hud and its buttons
const hud = createHud(uiRoot, t, {
  stampDown: (v: Verdict) => void (v === 'fair' ? (dom.stampFair = true) : (dom.stampRigged = true)),
  stampUp: (v: Verdict) => void (v === 'fair' ? (dom.stampFair = false) : (dom.stampRigged = false)),
  tool: () => (pendingTool = true),
  next: () => {
    if (ctl.run.phase === 'done') return ctl.run.mode === 'graveyard' ? startShift() : startNew();
    if (demo && demoOver(ctl.run)) return;
    pendingNext = true;
  },
  wishlist: () => platform.openStorePage(),
  again: () => startNew(),
  toTitle: () => toTitle(),
});

window.addEventListener('resize', () => room.resize());
room.setRenderScale(settings.get().renderScale);
settings.onChange((s: Settings) => room.setRenderScale(s.renderScale));

function readIntent(): Intent {
  input.poll();
  lastDevice = input.device;
  // a press on the canvas watches only if it began on the device
  if (input.pressed('point')) onDevice = ctl.run.phase === 'case' && room.pickNdc(input.pointer.nx, input.pointer.ny);
  if (!input.down('point')) onDevice = false;
  const watchDown = input.down('watch') || (input.down('point') && onDevice);
  const stampDown = input.down('stamp');
  if (!watchDown) latch.watch = false;
  if (!stampDown) latch.stamp = false;
  const intent: Intent = {
    watch: watchDown && !latch.watch,
    tool: input.pressed('tool') || pendingTool,
    choose: input.pressed('fair') ? 'fair' : input.pressed('rigged') ? 'rigged' : null,
    stampHeld: dom.stampFair ? 'fair' : dom.stampRigged ? 'rigged' : stampDown && !latch.stamp ? 'chosen' : null,
    next: (input.pressed('next') || pendingNext) && !(demo && demoOver(ctl.run)),
  };
  pendingTool = false;
  pendingNext = false;
  return intent;
}

function update(): void {
  if (mode !== 'play' || paused) {
    input.poll();
    return;
  }
  handle(step(ctl, readIntent()));
  if (dirty) persist();
}

const t0 = performance.now();
let lastFrame = t0;
function draw(): void {
  const now = performance.now();
  const dt = Math.min(0.1, (now - lastFrame) / 1000);
  lastFrame = now;
  const s = ctl.run;
  const cur = s.current;
  const budget = s.mode === 'graveyard' ? GRAVEYARD.candle : NIGHTS[s.night - 1]!.budget;
  room.frame({
    device: cur.device,
    gaff: cur.gaff,
    round: ctl.round,
    last: ctl.last,
    tool: ctl.tool ?? (cur.tool && s.phase === 'case' && !ctl.round && ctl.shown.looks === toolHeldAtLooks ? { t: 1, positive: cur.tool.positive } : null),
    looks: ctl.shown.looks,
    hits: ctl.shown.hits,
    wickFrac: s.wick / budget,
    wick: s.wick,
    fingers: s.fingers,
    watching: ctl.round !== null || ctl.watchHeld > 0,
    pointer: input.pointer,
    stampCharge: Math.min(1, ctl.charge / TIMING.stampHold),
    time: (now - t0) / 1000,
    reduceFlashing: settings.get().reduceFlashing,
    dt: testMode ? 1 : dt,
  });
  hud.update(ctl, {
    device: lastDevice,
    liveOdds,
    labels: room.labels(),
    demoOver: demo && s.mode !== 'graveyard' && demoOver(s),
    shift: s.mode === 'graveyard' ? { day: shiftBoard ? shiftBoard.slice(BOARD.length) : null, best: bestBefore, sent } : undefined,
  });
  sound.room(mode !== 'title', s.wick / budget, s.wick > 0);
}

const loop = createLoop(() => update(), draw);

// ---- title, pause, new run, the shift
function begin(run: RunState, seen: boolean): void {
  if (run.mode === 'graveyard') {
    slots.shift = run;
    bestBefore = shiftBest;
    settled = run.phase === 'done';
    sent = false;
  } else {
    slots.run = run;
    // the live-odds aid left on from a shift counts against this run's "without live odds"
    if (liveOdds) liveOddsUsed = true;
  }
  ctl = createController(run, seen);
  mode = 'play';
  latch.watch = latch.stamp = true;
  hud.hideTitle();
  persist();
}
function startNew(): void {
  liveOddsUsed = liveOdds;
  const seed = seedParam ?? ((Date.now() ^ (performance.now() * 1000)) >>> 0);
  begin(newRun(seed, nightParam ? { night: nightParam } : {}), ctl.seenReveal);
}

/** Leaderboard names are BOARD + the day, e.g. graveyard-2026-12-15. */
const BOARD = 'graveyard-';
/** Today as YYYY-MM-DD in UTC, so the whole world shares one day's tables and one board. */
function today(): string {
  if (dayParam) return dayParam;
  const d = new Date();
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}
/**
 * A new Graveyard Shift. The day's first is the daily shift (the day's seed, scored on the day's
 * board); any later one that day is practice with a seed of its own, so nobody can replay the day's
 * tables to climb the board. `seed` (tests) or ?seed= gives a practice shift on that seed.
 */
function startShift(seed?: number): void {
  const day = today();
  shiftBoard = null;
  let s: number;
  if (seed !== undefined) s = seed;
  else if (seedParam !== null) s = seedParam;
  else if (dailyTaken !== day) {
    const [y, m, d] = day.split('-').map(Number) as [number, number, number];
    s = dailySeed(y, m, d);
    shiftBoard = BOARD + day;
    dailyTaken = day;
  } else s = (Date.now() ^ (performance.now() * 1000)) >>> 0;
  begin(newShift(s), ctl.seenReveal);
}
function resumeShift(): void {
  if (slots.shift && slots.shift.phase !== 'done') begin(slots.shift, ctl.seenReveal);
  else startShift();
}
/** The campaign run that "Continue" would pick up (the demo never continues past its last night). */
function savedRun(): RunState | null {
  const r = slots.run;
  return r && r.phase !== 'done' && !(demo && r.night > DEMO_LAST_NIGHT) ? r : null;
}
function titleOptions(): TitleOptions {
  const saved = savedRun();
  const shift = slots.shift && slots.shift.phase !== 'done' ? slots.shift : null;
  return {
    canContinue: !!saved && seedParam === null && nightParam === null,
    night: saved?.night ?? 1,
    onBegin: startNew,
    onContinue: () => begin(saved!, ctl.seenReveal),
    // the demo cut is Nights 1 to 3 only
    shift: demo ? undefined : { resume: shift ? marks(shift) : null, best: shiftBest, onShift: resumeShift },
  };
}
function toTitle(): void {
  if (mode === 'play') persist();
  mode = 'title';
  dom.stampFair = dom.stampRigged = false;
  hud.showTitle(titleOptions());
}
/* The pause and settings menu is the kit's: Escape, the pad's Start, the round button top-right (the way in on
   a phone), or hiding the page opens it. While it is open the rules stop; drawing goes on. House Edge adds two
   rows: the live-odds aid (spec section 9) and starting over, which asks twice because it loses the run. */
const liveRow = { label: '', action: () => toggleLive() };
const titleRow = {
  label: '',
  action: () => {
    menu.close();
    toTitle();
  },
};
let newArmed = false;
const newRow = { label: '', action: () => askNew() };
function labelRows(): void {
  liveRow.label = t(liveOdds ? 'pause.liveOn' : 'pause.liveOff');
  titleRow.label = t('pause.toTitle');
  newRow.label = t(newArmed ? 'pause.newRunSure' : 'pause.newRun');
}
function toggleLive(): void {
  liveOdds = !liveOdds;
  // a shift has no "without live odds"; the campaign's flag is set when the campaign resumes
  if (liveOdds && ctl.run.mode !== 'graveyard') liveOddsUsed = true;
  labelRows();
  persist();
}
function askNew(): void {
  if (!newArmed) {
    newArmed = true;
    labelRows();
    return;
  }
  newArmed = false;
  labelRows();
  menu.close();
  startNew();
}
labelRows();
const menu = mountPauseMenu({
  root: document.body,
  t,
  settings,
  platform,
  audio,
  input,
  extra: [liveRow, newRow, titleRow],
  button: !reel,
  onPause: (p) => {
    paused = p;
    dom.stampFair = dom.stampRigged = false;
    onDevice = false;
    if (p) return;
    newArmed = false;
    labelRows();
    latch.watch = latch.stamp = true;
  },
});

/* A reel replays its scripted input from the first step; the HUD shows unless the reel says not to,
   but never the input prompt. */
const player = reel ? createReelPlayer({ name: reel.name, reel: reel.reel, hz: 60, advance: (n) => loop.advance(n), draw }) : null;
if (reel) {
  uiRoot.classList.add('reel');
  if (!reel.reel.hud) uiRoot.style.display = 'none';
}

// ---- the test hook. Everything it returns is serialisable.
const hook = {
  get seed() {
    return ctl.run.seed;
  },
  advance(n: number): void {
    loop.advance(n);
    draw();
  },
  snapshot() {
    const s = ctl.run;
    return {
      mode,
      platform: platform.kind,
      seed: s.seed,
      night: s.night,
      attempt: s.attempt,
      caseIndex: s.caseIndex,
      phase: s.phase,
      wick: s.wick,
      fingers: s.fingers,
      restarts: s.restarts,
      looks: s.current.looks,
      hits: s.current.hits,
      tool: s.current.tool,
      shown: { ...ctl.shown },
      round: ctl.round ? { ...ctl.round } : null,
      chosen: ctl.chosen,
      charge: ctl.charge,
      reveal: ctl.reveal ? { ...ctl.reveal } : null,
      steps: ctl.steps,
      logLength: s.log.length,
      liveOdds,
      liveOddsUsed,
      paused,
      demo,
      demoOver: demo && demoOver(s),
      achievements: [...unlocked],
      runMode: s.mode ?? 'campaign',
      marks: marks(s),
      shift: { board: shiftBoard, dailyTaken, best: shiftBest, bestBefore, settled, sent, saved: slots.shift ? marks(slots.shift) : null },
      campaignSaved: slots.run ? { night: slots.run.night, caseIndex: slots.run.caseIndex, phase: slots.run.phase } : null,
    };
  },
  state(): RunState {
    return cloneRun(ctl.run);
  },
  /** Start a run from the title screen, as the Sit down button does. */
  begin(): void {
    if (mode === 'title') startNew();
  },
  players(): string[] {
    return PLAYERS.map((p) => p.id);
  },
  /** Start a Graveyard Shift as its title button does (the day's shift, else practice); `seed` forces a practice shift on it. */
  startShift(seed?: number): void {
    startShift(seed);
  },
  /** The title button's other half: back to the shift in its slot. */
  resumeShift(): void {
    resumeShift();
  },
  /** Back to the title screen, as the pause menu's row does. */
  toTitle(): void {
    toTitle();
    draw();
  },
  /** The title screen's buttons, as shown. */
  titleButtons(): string[] {
    return [...document.querySelectorAll<HTMLElement>('.overlay.title button')].map((b) => b.textContent ?? '');
  },
  /** Plays the rest of the current night (or the whole shift) instantly through the rules with a simulated player. Returns its log. */
  play(policy: PlayerId, seed = 1) {
    if (mode === 'title') startNew();
    const rng = makeRng(seedFrom(seed, 'hands', policy));
    const log = ctl.run.mode === 'graveyard' ? playShift(ctl.run, policy, rng) : playNight(ctl.run, policy, rng);
    ctl = createController(ctl.run, ctl.seenReveal);
    checkAchievements();
    settleShift();
    persist();
    draw();
    return log;
  },
  /** Plays the current night at the table's real timing with scripted hands. Returns seconds per case. */
  drive(policy: PlayerId, style: Style = 'hold', seed = 1, maxSteps = 60 * 60 * 30) {
    if (mode === 'title') startNew();
    const hands = makeHands(policy, style, makeRng(seedFrom(seed, 'hands', policy)));
    const cases = playTimed(ctl, hands, { maxSteps, onStep: (ev) => handle(ev) });
    if (dirty) persist();
    draw();
    return { cases, median: median(cases.map((c) => c.seconds)) };
  },
  /** Steps n times with the given intent, as if a player held it. */
  hold(intent: Partial<Intent>, n = 1): void {
    const full: Intent = { watch: false, tool: false, choose: null, stampHeld: null, next: false, ...intent };
    for (let i = 0; i < n; i++) handle(step(ctl, full));
    if (dirty) persist();
    draw();
  },
  /** Resolves when every queued save has been written. */
  flush(): Promise<void> {
    return saving;
  },
  labels() {
    return room.labels();
  },
  audio() {
    return audio.stats();
  },
  /** The pause menu: open or not, its rows, and which has focus. */
  menu() {
    return menu.describe();
  },
  settings(): Settings {
    return settings.get();
  },
  /** Reel mode (?reel=<name>&test=1): advance to capture frame i, draw it, resolve once it is on screen. */
  frame(i: number): Promise<void> {
    if (!player) throw new Error('not in reel mode: open with ?reel=<name>&test=1');
    return player.frame(i);
  },
  reel(): ReelInfo | null {
    return player ? player.info : null;
  },
  /** RGBA of one canvas pixel, measured from the bottom-left corner in canvas pixels. */
  pixel(x: number, y: number): number[] {
    draw();
    return room.pixel(x, y);
  },
  size(): [number, number] {
    return [canvas.width, canvas.height];
  },
};
(window as unknown as { __test: typeof hook }).__test = hook;

// ---- boot
async function boot(): Promise<void> {
  if (reel) {
    begin(reelRun(reel.reel), false);
    if (reel.reel.input) input.play(reel.reel.input);
    draw();
    if (!testMode) loop.start();
    return;
  }
  const { data } = await store.load();
  liveOdds = data.liveOdds;
  liveOddsUsed = data.liveOddsUsed;
  slots.run = data.run;
  slots.shift = data.shift;
  shiftBoard = data.shiftBoard;
  dailyTaken = data.dailyTaken;
  shiftBest = data.shiftBest;
  labelRows();
  // the demo never continues a run from beyond its last night (a save from the full game)
  const saved = savedRun();
  if (testMode) {
    if (seedParam !== null || !saved) startNew();
    else begin(saved, data.seenReveal);
    draw();
    return;
  }
  if (seedParam !== null || nightParam !== null) ctl = createController(newRun(seedParam ?? 1, nightParam ? { night: nightParam } : {}), data.seenReveal);
  else if (saved) ctl = createController(cloneRun(saved), data.seenReveal);
  hud.showTitle(titleOptions());
  loop.start();
}
void boot();
