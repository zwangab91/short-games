import * as THREE from 'three';
import {
  createAudio,
  createInput,
  createLoop,
  createSettings,
  createStrings,
  getPlatform,
  kitStrings,
  makeRng,
  mountPauseMenu,
  type AudioStats,
  type InputLog,
  type Settings,
  type StringTable,
} from '@short/kit';
import table from '../content/strings.en.json';
import { newGame, update, type Actions, type GameState } from './game';

/* URL switches every game supports:
     ?seed=123   fixed seed (otherwise picked at start-up)
     ?test=1     do not start the frame loop; a test drives the game through window.__test   */
const params = new URLSearchParams(location.search);
const seed = params.has('seed') ? Number(params.get('seed')) >>> 0 : (Date.now() & 0x7fffffff) >>> 0;
const testMode = params.has('test');
const HZ = 60;

const platform = getPlatform({ game: 'template' });
// One t() for the game's lines and the kit's (pause menu); the game's table can override any kit.* line.
const t = createStrings({ ...kitStrings, ...(table as StringTable) }, (key) => console.error('missing string: ' + key));
const settings = await createSettings(platform, 'template');
let state: GameState = newGame(makeRng(seed));

const canvas = document.querySelector<HTMLCanvasElement>('#view')!;

/* Input: name the game's actions once and bind every device to them. Touch is first-class: a finger
   resting on the canvas holds `spin`, exactly like Space, the left button or the pad's A. */
const input = createInput(
  canvas,
  {
    spin: { keys: ['Space'], mouse: [0], pad: ['a'], touch: true },
    left: { keys: ['ArrowLeft', 'KeyA'], pad: ['left'] },
    right: { keys: ['ArrowRight', 'KeyD'], pad: ['right'] },
  },
  1 / HZ,
);

/** The only place input becomes rules actions: from the state frozen by poll(), never from live devices. */
function readActions(): Actions {
  input.poll();
  const keysTilt = (input.down('right') ? 1 : 0) - (input.down('left') ? 1 : 0);
  // While spinning with a finger or the mouse, the pointer's position leans the cube too.
  const pointerTilt = input.down('spin') && input.pointer.active ? input.pointer.nx : 0;
  return { spin: input.down('spin'), tap: input.pressed('spin'), tilt: keysTilt + input.axis('lx') + pointerTilt };
}

/* Sound: unlocks itself on the first click, tap or key press (browsers allow nothing before that).
   This one is made in code, so there is no file to credit; files go through audio.load(). */
const audio = createAudio();
audio.define('blip', 0.12, (t) => 0.4 * Math.sin(2 * Math.PI * 660 * t) * Math.exp(-t * 30));

const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b0b0d);
const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 50);
camera.position.set(0, 1.2, 3.2);
camera.lookAt(0, 0, 0);
const cube = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0xc9a227, roughness: 0.6 }));
scene.add(cube, new THREE.AmbientLight(0xffffff, 0.35));
const key = new THREE.DirectionalLight(0xfff2d0, 2.2);
key.position.set(2, 3, 2);
scene.add(key);

function resize(): void {
  const w = window.innerWidth;
  const h = window.innerHeight;
  // The player's render-scale setting: fewer pixels on weak hardware.
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2) * settings.get().renderScale);
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

const hud = document.querySelector<HTMLDivElement>('#hud')!;
const prompt = document.querySelector<HTMLDivElement>('#prompt')!;
function draw(): void {
  cube.rotation.y = state.angle;
  cube.rotation.z = -state.tilt;
  renderer.render(scene, camera);
  hud.textContent = t('hud.line', { step: state.step, where: platform.kind });
  prompt.textContent = t('hud.prompt.' + input.device);
}

/* Pause and settings menu: Escape, the pad's Start, the round button top-right (touch), the Steam overlay,
   or hiding the page open it. While it is open the rules stop; drawing goes on. */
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
settings.onChange(resize);

function step(dt: number): void {
  if (paused) return;
  for (const e of update(state, dt, readActions())) {
    if (e.type === 'tap') audio.play('blip', { bus: 'sfx', rate: 1 + 0.05 * (e.count % 5) });
  }
}

const loop = createLoop(step, draw, { hz: HZ });

/* The test hook every game exposes. Keep it small and serialisable. */
const hook = {
  seed,
  advance(n: number): void {
    loop.advance(n);
    draw();
  },
  snapshot(): GameState & { platform: string } {
    return { ...state, platform: platform.kind };
  },
  /** Start the game again from the same seed (for replay checks). */
  reset(): void {
    state = newGame(makeRng(seed));
    draw();
  },
  /** What input looked like at the last step, and which device the HUD is prompting for. */
  input(): { spin: boolean; held: number; device: string; fingers: number; pointer: { x: number; y: number; nx: number; ny: number; active: boolean } } {
    return { spin: input.down('spin'), held: input.held('spin'), device: input.device, fingers: input.fingers, pointer: { ...input.pointer } };
  },
  /** The sound graph: unlocked yet, voices started per bus, peak level on the master output. */
  audio(): AudioStats {
    return audio.stats();
  },
  /** The pause menu: open or not, its rows, and which has focus. */
  menu(): ReturnType<typeof menu.describe> {
    return menu.describe();
  },
  settings(): Settings {
    return settings.get();
  },
  record(): void {
    input.record();
  },
  stop(): InputLog {
    return input.stop();
  },
  play(log: InputLog): void {
    input.play(log);
  },
  /** RGBA of one canvas pixel, measured from the bottom-left corner in canvas pixels. */
  pixel(x: number, y: number): number[] {
    renderer.render(scene, camera);
    const gl = renderer.getContext();
    const px = new Uint8Array(4);
    gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    return Array.from(px);
  },
  size(): [number, number] {
    return [renderer.domElement.width, renderer.domElement.height];
  },
};
(window as unknown as { __test: typeof hook }).__test = hook;

if (testMode) draw();
else loop.start();
