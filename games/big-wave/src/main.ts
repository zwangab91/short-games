import * as THREE from 'three';
import {
  createAudio,
  createInput,
  createLoop,
  createSave,
  createSettings,
  createStrings,
  getPlatform,
  kitStrings,
  mountPauseMenu,
  type Settings,
  type StringTable,
} from '@short/kit';
import { WaterSim } from '@short/water';
import table from '../content/strings.en.json';
import fjordTuning from '../content/tuning/fjord.json';
import lakeTuning from '../content/tuning/lake.json';
import pondTuning from '../content/tuning/pond.json';
import { type Economy, type Family, type RunResult } from './rules/economy';
import {
  buy,
  enterStage,
  isUnlocked,
  migrateSave,
  newSave,
  nextStage,
  SAVE_VERSION,
  score,
  validateSave,
  type Progress,
  type SaveData,
  type Scored,
} from './rules/progress';
import { FALL_STEPS, newRun, speedAt, stepRun, type RunAction, type RunState } from './rules/run';
import { STAGES, stageBed, type StageDef, type StageKey } from './rules/stages';
import { flagHeight, flagRegion, stageHash, wallBudget, wallsBed } from './sim/setup';
import { addWall, removeWallNear, WALL_FAMILIES, wallsUsed, type WallFamily } from './sim/walls';
import { createHud, type UiAction, type WallsModel } from './ui/hud';
import { createView, type View } from './view/view';

/* URL switches every game supports:
     ?seed=123   fixed seed (Big Wave has no randomness in play; kept for the shared contract)
     ?test=1     do not start the frame loop; a test drives the game through window.__test
     ?fresh=1    ignore the saved game                                                       */
const params = new URLSearchParams(location.search);
const seed = params.has('seed') ? Number(params.get('seed')) >>> 0 : 1;
const testMode = params.has('test');
const HZ = 60;
const STEP = 1 / HZ;

const platform = getPlatform({ game: 'big-wave' });
// One t() for the game's lines and the kit's pause menu.
const t = createStrings({ ...kitStrings, ...(table as StringTable) }, (key) => console.error('missing string: ' + key));
const settings = await createSettings(platform, 'big-wave');

/** A stage's tuning table, made by spikes/water-big-wave from the reference solver. */
interface Tuning {
  hash: number;
  economy: unknown;
  /** reference[reflector][funnel][mass][impact]: the buyer's run at those levels. */
  reference: { at: number[]; runUp: number; flags: (number | null)[] }[][][][];
  buyer: { finishedOn: number | null; purchases: { run: number; family: Family }[] };
}
const TUNING: Record<StageKey, Tuning> = { pond: pondTuning as Tuning, lake: lakeTuning as Tuning, fjord: fjordTuning as Tuning };

const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
const uiRoot = document.querySelector<HTMLDivElement>('#ui')!;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
if (!WaterSim.supported(renderer)) {
  uiRoot.innerHTML = `<div class="bw-card" style="display:block">${t('nogl')}</div>`;
  throw new Error('WebGL2 float render targets unavailable');
}

/* ---- the stage being played: its terrain, table, solver and scene. Switching stages throws the
   whole record away and builds the next one; nothing in it outlives the stage. ---- */
interface Playing {
  stage: StageDef;
  bed: Float64Array;
  econ: Economy;
  tuning: Tuning;
  flagHeights: number[];
  sim: WaterSim;
  view: View;
  /** What the solver's bed holds now: plain, or the owned walls (reflector at a drop point, funnel). */
  walls: string;
}

function load(k: StageKey): Playing {
  const stage = STAGES[k];
  const bed = Float64Array.from(stageBed(stage));
  const tuning = TUNING[k];
  if (tuning.hash !== stageHash(stage)) console.error(`content/tuning/${k}.json was made for a different ${k}: rerun spikes/water-big-wave`);
  const sim = new WaterSim(renderer, {
    nx: stage.nx, ny: stage.ny, cell: stage.cell, dt: stage.dt, friction: stage.friction, wetDepth: stage.wetDepth, guardDepth: stage.guardDepth,
  });
  sim.setBed(bed);
  const view = createView(sim, stage, bed);
  return { stage, bed, econ: tuning.economy as Economy, tuning, flagHeights: stage.flags.map((f) => flagHeight(stage, bed, f)), sim, view, walls: '' };
}

/* ---- state ---- */
const saves = createSave<SaveData>(platform.kv, { game: 'big-wave', version: SAVE_VERSION, defaults: newSave, validate: validateSave, migrate: migrateSave });
let save: SaveData = newSave();
let cur: Playing = load(save.current);
/** The current stage's record, inside `save`. */
let progress: Progress = save.stages[save.current]!;
let run: RunState = newRun(cur.stage, null);
let scored: Scored | null = null;
let live: number | null = null;
let shopOpen = false;
let showDone = false;
/**
 * The wall tools, while their panel is open: the family being drawn, where the wall being drawn
 * starts (cells), and the cursor on the ground. Null when the panel is closed.
 */
let build: { family: WallFamily; start: [number, number] | null; cursor: [number, number] | null } | null = null;
let lastResult: (RunResult & { drop: [number, number]; mass: number; impact: number }) | null = null;
const pending: RunAction[] = [];
let scoring: Promise<void> | null = null;

function persist(): void {
  void saves.save(save).catch(() => {});
}

function stillWater(): void {
  cur.sim.fillToLevel(cur.stage.level);
  cur.sim.resetHighWater();
}

/**
 * Put the walls the player owns in place, and still the water around them: each family's drawn
 * walls, or its helper (the reflector behind the drop point, the funnel at the head).
 */
function placeWalls(force = false): void {
  const { reflector, funnel } = progress.owned;
  const drawn = progress.drawn;
  const follows = reflector > 0 && !drawn.reflector;
  const key = reflector > 0 || funnel > 0 ? `${reflector}:${funnel}:${follows ? run.drop.join(':') : ''}:${JSON.stringify(drawn)}` : 'plain';
  if (key === cur.walls && !force) return;
  cur.walls = key;
  const bed = key === 'plain' ? cur.bed : wallsBed(cur.stage, cur.bed, run.drop, progress.owned, drawn);
  cur.sim.setBed(bed);
  cur.view.setGround(bed);
  stillWater();
}

/** Wall families the player owns a level of on this stage. */
function ownedWalls(): WallFamily[] {
  return WALL_FAMILIES.filter((f) => progress.owned[f] > 0);
}

/**
 * Finish a wall from `a` to `b` (cells) for the family being drawn. A wall shorter than a cell is a
 * click: it removes the family's drawn wall nearest that point, if one is close. Returns whether
 * anything changed.
 */
function commitWall(a: [number, number], b: [number, number]): boolean {
  if (!build) return false;
  const f = build.family;
  const s = cur.stage;
  const list = progress.drawn[f] ?? [];
  const next = Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.75 ? removeWallNear(list, b[0], b[1]) : addWall(s, list, wallBudget(s, f, progress.owned[f]), a[0], a[1], b[0], b[1]);
  if (!next) return false;
  progress.drawn[f] = next;
  audio.play('buy', { bus: 'ui' });
  persist();
  return true;
}

/** Where the wall being drawn would end if finished at the cursor: short of it when the budget runs out; null if none fits. */
function wallEnd(): [number, number] | null {
  if (!build?.start || !build.cursor) return null;
  const f = build.family;
  const s = cur.stage;
  const list = progress.drawn[f] ?? [];
  const next = addWall(s, list, wallBudget(s, f, progress.owned[f]), build.start[0], build.start[1], build.cursor[0], build.cursor[1]);
  const w = next?.[next.length - 1];
  return w ? [w.x1, w.y1] : null;
}

function wallsModel(): WallsModel {
  const s = cur.stage;
  return {
    open: build !== null,
    family: build?.family ?? null,
    rows: ownedWalls().map((f) => ({
      family: f,
      used: wallsUsed(s, progress.drawn[f] ?? []),
      budget: wallBudget(s, f, progress.owned[f]),
      drawn: progress.drawn[f] !== undefined,
    })),
    cell: s.cell,
  };
}

/** Move to a stage between runs. Returns false if it is locked or a run is under way. */
function goTo(k: StageKey, keep = true): boolean {
  if (!(run.phase === 'aim' || run.phase === 'card') || scoring || !enterStage(save, k)) return false;
  if (k !== cur.stage.id) {
    cur.view.dispose();
    cur.sim.dispose();
    cur = load(k);
  }
  progress = save.stages[k]!;
  run = newRun(cur.stage, progress.owned.aim > 0 ? progress.aim : null);
  scored = null;
  live = null;
  lastResult = null;
  shopOpen = false;
  showDone = false;
  build = null;
  placeWalls(true);
  resize();
  if (keep) persist();
  return true;
}

/* ---- input: one action set, every device ---- */
const input = createInput(
  canvas,
  {
    act: { keys: ['Space', 'Enter'], pad: ['a'] },
    point: { mouse: [0], touch: true },
    shop: { keys: ['KeyS', 'Tab'], pad: ['y'] },
    walls: { keys: ['KeyW'], pad: ['x'] },
    erase: { keys: ['Delete', 'Backspace'], pad: ['b'] },
  },
  STEP,
);

/* ---- sound, made in code (no files): a plop scaled by the stone, a bell for a flag, a tick for a purchase ---- */
const audio = createAudio();
audio.define('plop', 0.9, (s) => {
  const f = 70 + 160 * Math.exp(-s * 9);
  return 0.7 * Math.sin(2 * Math.PI * f * s) * Math.exp(-s * 5) + 0.15 * Math.sin(2 * Math.PI * 37 * s * (1 + s)) * Math.exp(-s * 3);
});
audio.define('bell', 1.6, (s) => 0.25 * (Math.sin(2 * Math.PI * 880 * s) + 0.5 * Math.sin(2 * Math.PI * 1320 * s) + 0.3 * Math.sin(2 * Math.PI * 2210 * s)) * Math.exp(-s * 3));
audio.define('buy', 0.18, (s) => 0.3 * Math.sin(2 * Math.PI * (520 + 900 * s) * s) * Math.exp(-s * 14));

/* ---- DOM ---- */
const hud = createHud(uiRoot, t, (a: UiAction) => uiQueue.push(a));
const uiQueue: UiAction[] = [];
let pointerOnUi = false;
canvas.addEventListener('pointerdown', (e) => (pointerOnUi = hud.blocks(e.target)));

function applyUi(a: UiAction): void {
  switch (a.type) {
    case 'drop':
    case 'skip':
    case 'again':
      if (!shopOpen || a.type === 'skip') pending.push({ type: a.type });
      break;
    case 'buy':
      if ((run.phase === 'aim' || run.phase === 'card') && buy(cur.econ, progress, a.family)) {
        audio.play('buy', { bus: 'ui' });
        persist();
      }
      break;
    case 'shop':
      shopOpen = a.open && (run.phase === 'aim' || run.phase === 'card');
      if (shopOpen) build = null;
      break;
    case 'walls':
      openWalls(a.open);
      break;
    case 'wall':
      if (!build || progress.owned[a.family] < 1) break;
      if (a.mode === 'draw') {
        build.family = a.family;
        build.start = null;
        break;
      }
      // back to the helper, or no walls at all for this family (its whole length free to draw)
      if (a.mode === 'helper') delete progress.drawn[a.family];
      else progress.drawn[a.family] = [];
      build.start = null;
      persist();
      break;
    case 'continue':
      showDone = false;
      break;
    case 'stage':
      goTo(a.key);
      break;
  }
}

/** Open the wall tools between runs (leaving the score card for a fresh aim), or close them. */
function openWalls(open: boolean): void {
  const families = ownedWalls();
  if (!open || !(run.phase === 'aim' || run.phase === 'card') || !families.length || showDone) {
    build = null;
    return;
  }
  if (run.phase === 'card') pending.push({ type: 'again' });
  shopOpen = false;
  build = { family: families[0]!, start: null, cursor: null };
}

/**
 * One step of the wall tools. Mouse and touch: drag to draw a wall, click or tap one to remove it.
 * Gamepad (and keyboard): the stick moves the cursor, A starts and ends a wall, B removes the one
 * under the cursor.
 */
let lastPointer = '';
function updateBuild(): void {
  if (!build) return;
  const b = build;
  const s = cur.stage;
  const p = input.pointer;
  const pointing = input.device === 'mouse' || input.device === 'touch';
  const at = `${p.nx}:${p.ny}:${cur.walls}`;
  if (pointing && p.active && at !== lastPointer) {
    lastPointer = at;
    const c = cur.view.pickGround(p.nx, p.ny);
    if (c) b.cursor = c;
  }
  const ax = input.axis('lx');
  const ay = input.axis('ly');
  if (ax !== 0 || ay !== 0) {
    const c = b.cursor ?? [run.drop[0], run.drop[1]];
    const [dx, dy] = cur.view.stickStep(ax, ay);
    b.cursor = [Math.min(s.nx - 1, Math.max(0, c[0] + dx * 0.9)), Math.min(s.ny - 1, Math.max(0, c[1] + dy * 0.9))];
  }
  if (input.pressed('point') && p.active && !pointerOnUi) {
    const c = cur.view.pickGround(p.nx, p.ny);
    if (c) {
      b.cursor = c;
      b.start = c;
    }
  }
  if (input.released('point') && b.start) {
    if (b.cursor) commitWall(b.start, b.cursor);
    b.start = null;
  }
  if (input.pressed('act')) {
    if (!b.cursor) b.cursor = [run.drop[0], run.drop[1]];
    else if (!b.start) b.start = b.cursor;
    else {
      commitWall(b.start, b.cursor);
      b.start = null;
    }
  }
  if (input.pressed('erase') && b.cursor) {
    b.start = null;
    commitWall(b.cursor, b.cursor);
  }
}

function levels() {
  return { mass: progress.owned.mass, impact: progress.owned.impact };
}

/** Read the score once the last solver step has been queued: stats arrive a frame or two later. */
function requestScore(): void {
  const drop: [number, number] = [run.drop[0], run.drop[1]];
  const lv = levels();
  const { sim, stage } = cur;
  const reads = [sim.stats(stage.targetShore), ...stage.flags.map((f) => sim.stats(flagRegion(stage, f)))];
  scoring = Promise.all(reads).then(([shore, ...flags]) => {
    const result: RunResult = {
      runUp: shore!.highestWetBed - stage.level,
      flags: flags.map((f) => (Number.isFinite(f.highestWetBed) ? f.highestWetBed - stage.level : null)),
    };
    lastResult = { ...result, drop, ...lv };
    pending.push({ type: 'scored', result });
    scoring = null;
  });
}

let liveBusy = false;
function readLive(): void {
  if (liveBusy) return;
  liveBusy = true;
  const { sim, stage } = cur;
  void sim.stats(stage.targetShore).then((s) => {
    if (sim !== cur.sim) return void (liveBusy = false);
    live = s.highestWetBed - stage.level;
    liveBusy = false;
  });
}

/* ---- pause and settings: Escape, the pad's Start, the round button, the Steam overlay or hiding the
   page open the kit's menu. While it is open the rules and the wave stop; drawing goes on. ---- */
let paused = false;
const menu = mountPauseMenu({
  root: document.body,
  t,
  settings,
  platform,
  audio,
  input,
  onPause: (p) => {
    paused = p;
  },
});

/* ---- one fixed step ---- */
function update(): void {
  if (paused) return;
  input.poll();
  while (uiQueue.length) applyUi(uiQueue.shift()!);
  const canAim = progress.owned.aim > 0;
  const actions: RunAction[] = pending.splice(0);
  if (input.pressed('shop') && (run.phase === 'aim' || run.phase === 'card')) {
    shopOpen = !shopOpen;
    if (shopOpen) build = null;
  }
  if (input.pressed('walls')) openWalls(build === null);
  if (build && !shopOpen && !showDone) updateBuild();
  else if (!shopOpen && !showDone) {
    if (input.pressed('act')) actions.push({ type: run.phase === 'aim' ? 'drop' : run.phase === 'sim' ? 'skip' : 'again' });
    if (input.pressed('point') && input.pointer.active && !pointerOnUi) {
      const cell = cur.view.pick(input.pointer.nx, input.pointer.ny);
      if (cell && (run.phase === 'aim' || run.phase === 'card')) {
        if (run.phase === 'card') actions.push({ type: 'again' });
        if (canAim) actions.push({ type: 'aimAt', x: cell[0], y: cell[1] });
        else actions.push({ type: 'drop' });
      }
    }
    // a stick moves the aim point
    const ax = input.axis('lx');
    const ay = input.axis('ly');
    if (canAim && run.phase === 'aim' && (ax !== 0 || ay !== 0)) {
      const [dx, dy] = cur.view.stickStep(ax, ay);
      actions.push({ type: 'aimAt', x: run.drop[0] + dx * 0.9, y: run.drop[1] + dy * 0.9 });
    }
  }
  const before = run.drop;
  const { sim, stage, bed, econ, flagHeights } = cur;
  for (const e of stepRun(run, stage, levels(), canAim, bed, actions, STEP)) {
    switch (e.type) {
      case 'dropped':
        build = null;
        placeWalls(true);
        live = null;
        shopOpen = false;
        break;
      case 'impact':
        sim.splash(e.splash.cx, e.splash.cy, e.splash.volume, e.splash.radius);
        audio.play('plop', { bus: 'sfx', rate: 1.25 - 0.12 * progress.owned.mass, volume: 0.6 + 0.12 * progress.owned.mass });
        break;
      case 'solve':
        sim.step(e.steps);
        break;
      case 'settled':
        requestScore();
        break;
      case 'result':
        scored = score(econ, flagHeights, progress, e.result);
        if (scored.newFlags.length) audio.play('bell', { bus: 'sfx' });
        if (scored.finishedNow) showDone = true;
        persist();
        break;
    }
  }
  if (run.drop !== before && canAim) {
    progress.aim = [run.drop[0], run.drop[1]];
  }
  // the walls follow the aim point between runs (and appear the moment they are bought)
  if (run.phase === 'aim') placeWalls();
  if (run.phase === 'sim' && loop.step % 8 === 0) readLive();
  // while the funnel is being drawn, the camera looks down on the head, where its walls go
  cur.view.follow(run.phase === 'sim' || run.phase === 'scoring' ? run.solved * stage.dt : build?.family === 'funnel' ? 'build' : null, STEP);
}

/* ---- drawing ---- */
function resize(): void {
  const w = window.innerWidth;
  const h = window.innerHeight;
  // the player's render-scale setting: fewer pixels on weak hardware
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2) * settings.get().renderScale);
  renderer.setSize(w, h, false);
  cur.view.resize(w, h);
}
window.addEventListener('resize', resize);
settings.onChange(resize);
resize();

function draw(alpha = 0): void {
  const canAim = progress.owned.aim > 0;
  const { view, stage, econ, flagHeights } = cur;
  view.setMarker(run.drop[0], run.drop[1], run.phase === 'aim' || run.phase === 'card', canAim);
  if (run.phase === 'falling' && run.splash) view.setStone(run.splash, Math.min(1, (run.t + alpha) / FALL_STEPS));
  else view.setStone(null, 0);
  view.setFlags(progress.flags);
  view.setBest(progress.best);
  view.setMass(progress.owned.mass);
  view.setBuild(build?.cursor ? { cursor: build.cursor, start: build.start, end: build.start ? wallEnd() : null } : null);
  view.tick(STEP);
  renderer.render(view.scene, view.camera);
  hud.render({
    stage, econ, progress, run, device: input.device, live, speed: speedAt(stage, run.clock), shopOpen, scored, done: showDone,
    goalHeight: flagHeights[flagHeights.length - 1]!,
    stages: (Object.keys(STAGES) as StageKey[]).filter((k) => k !== stage.id && isUnlocked(save, k)),
    next: ((n) => (n && isUnlocked(save, n) ? n : null))(nextStage(stage.id)),
    walls: wallsModel(),
  });
}

const loop = createLoop(update, draw, { hz: HZ, maxSteps: 4 });

/* ---- the test hook ---- */
async function settle(): Promise<void> {
  for (let i = 0; i < 50 && (scoring || pending.length || run.phase === 'scoring'); i++) {
    if (scoring) await scoring;
    loop.advance(1);
  }
}

const hook = {
  seed,
  advance(n: number): void {
    loop.advance(n);
    draw();
  },
  snapshot() {
    return {
      stage: cur.stage.id, phase: run.phase, drop: [...run.drop], solved: run.solved, simSteps: cur.sim.steps, substeps: cur.sim.substeps,
      progress: JSON.parse(JSON.stringify(progress)) as Progress, scored, live, shopOpen, showDone, walls: cur.walls,
      build: build ? { family: build.family, start: build.start, cursor: build.cursor, end: wallEnd() } : null,
    };
  },
  /** Step the rules n times without drawing: scripted play at full speed (game time is still n steps). */
  steps(n: number): void {
    loop.advance(n);
  },
  /** Aim (if owned) and drop. Without arguments, drop where the marker is. */
  drop(x?: number, y?: number): void {
    if (run.phase === 'card') pending.push({ type: 'again' });
    if (x !== undefined && y !== undefined) pending.push({ type: 'aimAt', x, y });
    pending.push({ type: 'drop' });
    loop.advance(1);
    draw();
  },
  /** Step to the end of the run with no rendering in between, wait for the score, and return it. */
  async finishRun() {
    for (let i = 0; i < 100000 && (run.phase === 'falling' || run.phase === 'sim'); i++) loop.advance(1);
    await settle();
    draw();
    return hook.lastRun();
  },
  lastRun() {
    return lastResult ? { ...lastResult, scored } : null;
  },
  buy(family: Family): boolean {
    uiQueue.push({ type: 'buy', family });
    const before = progress.spray;
    loop.advance(1);
    draw();
    return progress.spray < before;
  },
  ui(a: UiAction): void {
    uiQueue.push(a);
    loop.advance(1);
    draw();
  },
  /** The pause menu: open or not, its rows, and which has focus. */
  menu(): ReturnType<typeof menu.describe> {
    return menu.describe();
  },
  settings(): Settings {
    return settings.get();
  },
  /** Replace the save in memory (for screenshots of later stages); false if it does not validate. */
  restore(data: SaveData): boolean {
    if (!validateSave(data) || !(run.phase === 'aim' || run.phase === 'card')) return false;
    save = JSON.parse(JSON.stringify(data)) as SaveData;
    const ok = goTo(save.current, false);
    draw();
    return ok;
  },
  /** Move to a stage, as the travel buttons do; false if it is locked or a run is under way. */
  stage(k: StageKey): boolean {
    const ok = goTo(k);
    draw();
    return ok;
  },
  get economy(): Economy {
    return cur.econ;
  },
  get reference(): Tuning['reference'] {
    return cur.tuning.reference;
  },
  get buyer(): Tuning['buyer'] {
    return cur.tuning.buyer;
  },
  get physicsHash(): number {
    return cur.tuning.hash;
  },
  stats: () => cur.sim.statsNow(cur.stage.targetShore),
  /** Hand the camera back to the view after camera() moved it. */
  cameraAuto(): number[] {
    cur.view.resetCamera();
    draw();
    return cur.view.camera.position.toArray();
  },
  /** Move the camera (metres) for screenshots; returns where it is. */
  camera(pos?: [number, number, number], target?: [number, number, number]): number[] {
    if (pos) cur.view.camera.position.set(...pos);
    if (target) cur.view.camera.lookAt(...target);
    draw();
    return cur.view.camera.position.toArray();
  },
  pixel(x: number, y: number): number[] {
    renderer.render(cur.view.scene, cur.view.camera);
    const gl = renderer.getContext();
    const px = new Uint8Array(4);
    gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    return Array.from(px);
  },
  size(): [number, number] {
    return [renderer.domElement.width, renderer.domElement.height];
  },
  /** Client coordinates of a cell on the still water (or, with `ground`, on the ground as drawn), for clicking it. */
  screenOf(x: number, y: number, ground = false): [number, number] {
    const { stage } = cur;
    const h = ground ? Math.max(stage.level, cur.sim.getBed()[Math.round(y) * stage.nx + Math.round(x)]!) : stage.level;
    const v = new THREE.Vector3(x * stage.cell, h, y * stage.cell).project(cur.view.camera);
    const r = canvas.getBoundingClientRect();
    return [r.left + ((v.x + 1) / 2) * r.width, r.top + ((1 - v.y) / 2) * r.height];
  },
};
(window as unknown as { __test: typeof hook }).__test = hook;

/* ---- start ---- */
void (async () => {
  if (!params.has('fresh')) {
    const { data } = await saves.load();
    save = data;
  }
  if (!goTo(save.current, false)) goTo('pond', false);
  draw();
  (window as unknown as { __ready: boolean }).__ready = true;
  if (!testMode) loop.start();
})();
