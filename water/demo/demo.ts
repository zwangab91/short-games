/* Pond demo for @short/water: click or tap the water to drop a splash. ?test=1 stops the frame loop
   so that test/smoke.cjs can drive it through window.__test. */
import * as THREE from 'three';
import { WaterSim, createTerrain, createWaterSurface } from '../src/index';
import { POND, pondBed } from './pond';

const params = new URLSearchParams(location.search);
const testMode = params.has('test');
const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
const info = document.querySelector<HTMLDivElement>('#info')!;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
if (!WaterSim.supported(renderer)) {
  info.textContent = 'This browser cannot run the water: it needs WebGL2 with float render targets.';
  throw new Error('WebGL2 float render targets unavailable');
}

const { nx, ny, cell } = POND;
const sim = new WaterSim(renderer, { nx, ny, cell, dt: POND.dt, friction: 0.02, guardDepth: POND.guardDepth });
sim.setBed(pondBed());
sim.fillToLevel(POND.level);
sim.resetHighWater();

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xcfe3ea);
const terrain = createTerrain(sim, { palette: [0x5b6e58, 0x7d7a5e, 0xd9c79a, 0x9cbf6a, 0x6f9a50, 0x557d3f], range: [-1.0, 0.75] });
const water = createWaterSurface(sim, { depthScale: 0.6 });
scene.add(terrain, water);

const centre = new THREE.Vector3((nx - 1) * cell * 0.5, 0, (ny - 1) * cell * 0.5);
const camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 200);
camera.position.set(centre.x - 2, 13.5, centre.z + 17);
camera.lookAt(centre.x, -0.8, centre.z + 1);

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

let drops = 0;
let lastStats = { volume: 0, maxDepth: 0, highestWetBed: -Infinity };
const raycaster = new THREE.Raycaster();
const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -POND.level);

function cellAt(clientX: number, clientY: number): [number, number] | null {
  const r = canvas.getBoundingClientRect();
  const ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const hit = raycaster.ray.intersectPlane(plane, new THREE.Vector3());
  if (!hit) return null;
  const x = hit.x / cell;
  const y = hit.z / cell;
  return x >= 0 && y >= 0 && x <= nx - 1 && y <= ny - 1 ? [x, y] : null;
}

function drop(x: number, y: number): void {
  sim.splash(x, y, 0.12, 3);
  drops++;
}

canvas.addEventListener('pointerdown', (e) => {
  const c = cellAt(e.clientX, e.clientY);
  if (c) drop(c[0], c[1]);
});

function draw(): void {
  renderer.render(scene, camera);
  const top = Number.isFinite(lastStats.highestWetBed) ? (lastStats.highestWetBed - POND.level).toFixed(3) : '-';
  info.textContent = `Click the water.  drops ${drops}  ·  steps ${sim.steps}  ·  highest wet bank ${top} m above the pond`;
}

let frame = 0;
function tick(): void {
  sim.step(2);
  if (++frame % 15 === 0) void sim.stats().then((s) => (lastStats = s));
  draw();
  requestAnimationFrame(tick);
}

const hook = {
  advance(n: number): void {
    sim.step(n);
    lastStats = sim.statsNow();
    draw();
  },
  snapshot() {
    return { steps: sim.steps, drops, ...sim.statsNow() };
  },
  drop,
  /** Client coordinates of a cell's centre on screen, for clicking it. */
  screenOf(x: number, y: number): [number, number] {
    const v = new THREE.Vector3(x * cell, POND.level, y * cell).project(camera);
    const r = canvas.getBoundingClientRect();
    return [r.left + ((v.x + 1) / 2) * r.width, r.top + ((1 - v.y) / 2) * r.height];
  },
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
else requestAnimationFrame(tick);
