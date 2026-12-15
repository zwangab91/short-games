import * as THREE from 'three';
import { createLoop, createStrings, getPlatform, makeRng, type StringTable } from '@short/kit';
import table from '../content/strings.en.json';
import { newGame, update, type GameState } from './game';

/* URL switches every game supports:
     ?seed=123   fixed seed (otherwise picked at start-up)
     ?test=1     do not start the frame loop; a test drives the game through window.__test   */
const params = new URLSearchParams(location.search);
const seed = params.has('seed') ? Number(params.get('seed')) >>> 0 : (Date.now() & 0x7fffffff) >>> 0;
const testMode = params.has('test');

const platform = getPlatform({ game: 'full-table' });
const t = createStrings(table as StringTable, (key) => console.error('missing string: ' + key));
const state: GameState = newGame(makeRng(seed));

const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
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
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

const hud = document.querySelector<HTMLDivElement>('#hud')!;
function draw(): void {
  cube.rotation.y = state.angle;
  renderer.render(scene, camera);
  hud.textContent = t('hud.line', { step: state.step, where: platform.kind });
}

const loop = createLoop((dt) => update(state, dt), draw);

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
