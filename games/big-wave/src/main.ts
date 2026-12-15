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
import tuning from '../content/tuning/pond.json';
import { type Economy, type Family, type RunResult } from './rules/economy';
import { buy, newProgress, score, SAVE_VERSION, validateProgress, type Progress, type Scored } from './rules/progress';
import { FALL_STEPS, newRun, speedAt, stepRun, type RunAction, type RunState } from './rules/run';
import { POND, stageBed } from './rules/stages';
import { flagHeight, flagRegion, stageHash } from './sim/setup';
import { createHud, type UiAction } from './ui/hud';
import { createView } from './view/view';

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
const stage = POND;
const bed = stageBed(stage);
const econ = tuning.economy as Economy;
const flagHeights = stage.flags.map((f) => flagHeight(stage, bed, f));
if (tuning.hash !== stageHash(stage)) console.error('content/tuning/pond.json was made for a different pond: rerun spikes/water-big-wave');

const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
const uiRoot = document.querySelector<HTMLDivElement>('#ui')!;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
if (!WaterSim.supported(renderer)) {
  uiRoot.innerHTML = `<div class="bw-card" style="display:block">${t('nogl')}</div>`;
  throw new Error('WebGL2 float render targets unavailable');
}

const sim = new WaterSim(renderer, {
  nx: stage.nx, ny: stage.ny, cell: stage.cell, dt: stage.dt, friction: stage.friction, wetDepth: stage.wetDepth, guardDepth: stage.guardDepth,
});
sim.setBed(bed);
function stillWater(): void {
  sim.fillToLevel(stage.level);
  sim.resetHighWater();
}
stillWater();
const view = createView(sim, stage, bed);

/* ---- state ---- */
const saves = createSave<Progress>(platform.kv, { game: 'big-wave', version: SAVE_VERSION, defaults: () => newProgress(stage.flags.length), validate: validateProgress });
let progress: Progress = newProgress(stage.flags.length);
let run: RunState = newRun(stage, null);
let scored: Scored | null = null;
let live: number | null = null;
let shopOpen = false;
let showDone = false;
let lastResult: (RunResult & { drop: [number, number]; mass: number; impact: number }) | null = null;
const pending: RunAction[] = [];
let scoring: Promise<void> | null = null;

function persist(): void {
  void saves.save(progress).catch(() => {});
}

/* ---- input: one action set, every device ---- */
const input = createInput(
  canvas,
  {
    act: { keys: ['Space', 'Enter'], pad: ['a'] },
    point: { mouse: [0], touch: true },
    shop: { keys: ['KeyS', 'Tab'], pad: ['y'] },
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
      if ((run.phase === 'aim' || run.phase === 'card') && buy(econ, progress, a.family)) {
        audio.play('buy', { bus: 'ui' });
        persist();
      }
      break;
    case 'shop':
      shopOpen = a.open && (run.phase === 'aim' || run.phase === 'card');
      break;
    case 'continue':
      showDone = false;
      break;
  }
}

function levels() {
  return { mass: progress.owned.mass, impact: progress.owned.impact };
}

/** Read the score once the last solver step has been queued: stats arrive a frame or two later. */
function requestScore(): void {
  const drop: [number, number] = [run.drop[0], run.drop[1]];
  const lv = levels();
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
  void sim.stats(stage.targetShore).then((s) => {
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
  if (input.pressed('shop') && (run.phase === 'aim' || run.phase === 'card')) shopOpen = !shopOpen;
  if (!shopOpen && !showDone) {
    if (input.pressed('act')) actions.push({ type: run.phase === 'aim' ? 'drop' : run.phase === 'sim' ? 'skip' : 'again' });
    if (input.pressed('point') && input.pointer.active && !pointerOnUi) {
      const cell = view.pick(input.pointer.nx, input.pointer.ny);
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
      actions.push({ type: 'aimAt', x: run.drop[0] + ax * 0.9, y: run.drop[1] - ay * 0.9 });
    }
  }
  const before = run.drop;
  for (const e of stepRun(run, stage, levels(), canAim, bed, actions, STEP)) {
    switch (e.type) {
      case 'dropped':
        stillWater();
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
  if (run.phase === 'sim' && loop.step % 8 === 0) readLive();
}

/* ---- drawing ---- */
function resize(): void {
  const w = window.innerWidth;
  const h = window.innerHeight;
  // the player's render-scale setting: fewer pixels on weak hardware
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2) * settings.get().renderScale);
  renderer.setSize(w, h, false);
  view.resize(w, h);
}
window.addEventListener('resize', resize);
settings.onChange(resize);
resize();

function draw(alpha = 0): void {
  const canAim = progress.owned.aim > 0;
  view.setMarker(run.drop[0], run.drop[1], run.phase === 'aim' || run.phase === 'card', canAim);
  if (run.phase === 'falling' && run.splash) view.setStone(run.splash, Math.min(1, (run.t + alpha) / FALL_STEPS));
  else view.setStone(null, 0);
  view.setFlags(progress.flags);
  view.setBest(progress.best);
  view.tick(STEP);
  renderer.render(view.scene, view.camera);
  hud.render({
    stage, econ, progress, run, device: input.device, live, speed: speedAt(stage, run.clock), shopOpen, scored, done: showDone,
    goalHeight: flagHeights[flagHeights.length - 1]!,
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
      phase: run.phase, drop: [...run.drop], solved: run.solved, simSteps: sim.steps, substeps: sim.substeps,
      progress: JSON.parse(JSON.stringify(progress)) as Progress, scored, live, shopOpen, showDone,
    };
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
  economy: econ,
  reference: tuning.reference,
  physicsHash: tuning.hash,
  stats: () => sim.statsNow(stage.targetShore),
  /** Move the camera (metres) for screenshots; returns where it is. */
  camera(pos?: [number, number, number], target?: [number, number, number]): number[] {
    if (pos) view.camera.position.set(...pos);
    if (target) view.camera.lookAt(...target);
    draw();
    return view.camera.position.toArray();
  },
  pixel(x: number, y: number): number[] {
    renderer.render(view.scene, view.camera);
    const gl = renderer.getContext();
    const px = new Uint8Array(4);
    gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    return Array.from(px);
  },
  size(): [number, number] {
    return [renderer.domElement.width, renderer.domElement.height];
  },
  /** Client coordinates of a cell on the still water, for clicking it. */
  screenOf(x: number, y: number): [number, number] {
    const v = new THREE.Vector3(x * stage.cell, stage.level, y * stage.cell).project(view.camera);
    const r = canvas.getBoundingClientRect();
    return [r.left + ((v.x + 1) / 2) * r.width, r.top + ((1 - v.y) / 2) * r.height];
  },
};
(window as unknown as { __test: typeof hook }).__test = hook;

/* ---- start ---- */
void (async () => {
  if (!params.has('fresh')) {
    const { data } = await saves.load();
    progress = data;
    if (progress.flags.length !== stage.flags.length) progress = newProgress(stage.flags.length);
    run = newRun(stage, progress.owned.aim > 0 ? progress.aim : null);
  }
  draw();
  (window as unknown as { __ready: boolean }).__ready = true;
  if (!testMode) loop.start();
})();
