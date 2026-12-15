/* Dev-only preview of one device (not part of the production build).
   /dev/devices.html?device=coin&t=0.8&cosmetic=0&hit=1     a round pose
   /dev/devices.html?device=coin&rest=0&hit=1               resting on the last outcome (rest=-1: neutral)
   /dev/devices.html?device=coin&tool=0.9&positive=1        the tool
   /dev/devices.html?device=coin&play=1                     loops rounds at 1.2 s (add &fast=1 for 0.11 s)
   Lit like the room: one warm candle up and to the left, a very dim ambient. Renders at 540 px tall. */
import * as THREE from 'three';
import type { DeviceId } from '../src/rules';
import { createDevice } from '../src/view/devices';

const q = new URLSearchParams(location.search);
const id = (q.get('device') ?? 'coin') as DeviceId;
const num = (k: string, d: number): number => (q.has(k) ? Number(q.get(k)) : d);

const H = 540;
const W = Math.round((H * 16) / 10);
const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
renderer.setPixelRatio(1);
renderer.setSize(W, H, false);
canvas.style.width = 'auto';
canvas.style.height = '100vh';

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x050506);
const camera = new THREE.PerspectiveCamera(num('fov', 40), W / H, 0.05, 20);
camera.position.set(0, num('cy', 0.55), num('cz', 0.8));
camera.lookAt(0, 0.14, 0);

const felt = new THREE.Mesh(new THREE.PlaneGeometry(3, 3), new THREE.MeshStandardMaterial({ color: 0x1d4a2c, roughness: 0.95 }));
felt.rotation.x = -Math.PI / 2;
scene.add(felt);
const candle = new THREE.PointLight(0xffc07a, num('light', 2.2), 0, 2);
candle.position.set(-0.35, 0.55, 0.25);
scene.add(candle, new THREE.AmbientLight(0xffe0b0, num('ambient', 0.1)));

const device = createDevice(id);
scene.add(device.root);

const info = document.querySelector<HTMLDivElement>('#info')!;
function pose(now: number): void {
  if (q.has('play')) {
    const len = q.has('fast') ? 0.11 : 1.2;
    const n = Math.floor(now / 1000 / len);
    const t = (now / 1000 / len) % 1;
    const hit = ((n * 2654435761) >>> 0) % 3 === 0;
    const cosmetic = demoCosmetic(id, hit, n);
    device.round(t, cosmetic, hit);
    info.textContent = `${id} round ${n} t=${t.toFixed(2)} cosmetic=${cosmetic} hit=${hit}`;
  } else if (q.has('tool')) {
    device.rest(q.has('cosmetic') ? { cosmetic: num('cosmetic', 0), hit: num('hit', 0) === 1 } : null);
    device.tool(num('tool', 0.9), num('positive', 0) === 1);
    info.textContent = `${id} tool t=${q.get('tool')} positive=${q.get('positive') ?? 0}`;
  } else if (q.has('rest')) {
    const c = num('rest', -1);
    device.rest(c < 0 ? null : { cosmetic: c, hit: num('hit', 0) === 1 });
    info.textContent = `${id} rest ${c}`;
  } else {
    const t = num('t', 0.8);
    device.round(t, num('cosmetic', 0), num('hit', 0) === 1);
    info.textContent = `${id} t=${t} cosmetic=${q.get('cosmetic') ?? 0} hit=${q.get('hit') ?? 0}`;
  }
  if (q.has('noinfo')) info.textContent = '';
}

/** Any cosmetic consistent with the hit, for the looping preview (the game uses cosmeticFor). */
function demoCosmetic(d: DeviceId, hit: boolean, n: number): number {
  const r = (m: number): number => ((n * 40503 + 12345) >>> 0) % m;
  switch (d) {
    case 'coin': return hit ? 0 : 1;
    case 'die': return hit ? 6 : 1 + r(5);
    case 'cards': return r(4) * 13 + (hit ? 9 + r(4) : r(9));
    case 'wheel': return hit ? r(3) : 3 + r(9);
    case 'drum': return hit ? r(5) : 5 + r(15);
    case 'slots': {
      if (hit) return r(6) * 43;
      const v = r(216);
      return v % 43 === 0 ? (v + 1) % 216 : v;
    }
    case 'shell': {
      const pick = r(3);
      return pick * 3 + (hit ? pick : (pick + 1 + (n % 2)) % 3);
    }
  }
}

function frame(now: number): void {
  pose(now);
  renderer.render(scene, camera);
  const stats = { triangles: renderer.info.render.triangles - 2, calls: renderer.info.render.calls - 1, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures };
  (window as unknown as { __stats: typeof stats }).__stats = stats;
  (window as unknown as { __ready: boolean }).__ready = true;
  if (q.has('play')) requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
(window as unknown as { __device: typeof device }).__device = device;
/** For checks: dispose the device, render once more, report what the renderer still holds. */
(window as unknown as { __dispose: () => object }).__dispose = () => {
  device.dispose();
  renderer.render(scene, camera);
  return { ...renderer.info.memory };
};
