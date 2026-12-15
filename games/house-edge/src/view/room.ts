/* The room: one table, one candle, the House's man across from you, the device, the tally of
   chips between two chalk lines, and your hand. Built from simple shapes in code and lit by the
   candle alone (docs/games/01-house-edge.md section 7). Reads state; never decides an outcome. */
import * as THREE from 'three';
import { chalkLines, type DeviceId } from '../rules';
import { createScreen, type Screen } from './screen';
import { createDevice } from './devices';
import type { DeviceModel } from './types';


/** How much larger than built each device stands on the felt (built to fit DEVICE_FRAME). */
const DEVICE_SCALE: Record<DeviceId, number> = { coin: 1.6, die: 1.45, cards: 1.35, shell: 1.2, wheel: 1, drum: 1.05, slots: 1 };

/** Internal render height at render scale 1 (spec section 8: 540 lines, upscaled with hard pixels). */
const INTERNAL_HEIGHT = 540;
export interface RoomFrame {
  device: DeviceId;
  gaff: string;
  round: null | { t: number; hit: boolean; cosmetic: number; index?: number };
  last: null | { hit: boolean; cosmetic: number };
  tool: null | { t: number; positive: boolean };
  /** The tally as shown (lags the rules until a round lands). */
  looks: number;
  hits: number;
  /** Wick left as a fraction of tonight's candle, and in units. */
  wickFrac: number;
  wick: number;
  fingers: number;
  watching: boolean;
  pointer: { nx: number; ny: number; active: boolean };
  /** 0..1 while a stamp is being held down. */
  stampCharge: number;
  /** Seconds since start, for flicker only (cosmetic). */
  time: number;
  /** The player's reduce-flashing setting: the flame barely flickers. */
  reduceFlashing?: boolean;
  /** Seconds since the last frame. */
  dt: number;
}

export interface ScreenPoint {
  x: number;
  y: number;
  visible: boolean;
}

export interface Room {
  readonly renderer: THREE.WebGLRenderer;
  readonly screen: Screen;
  setDevice(id: DeviceId): void;
  frame(f: RoomFrame): void;
  resize(): void;
  /** The render-scale setting (1, 0.75, 0.5): fewer internal pixels on weak hardware. */
  setRenderScale(s: number): void;
  /** True when a point in CSS pixels is on the device (or near enough to count on a phone). */
  pickDevice(clientX: number, clientY: number): boolean;
  /** The same, from a pointer in -1..1 with y up (the kit's pointer.nx, ny). */
  pickNdc(nx: number, ny: number): boolean;
  /** Where to put the DOM labels for the chalk lines and the tally, in CSS pixels. */
  labels(): { honest: ScreenPoint; crooked: ScreenPoint; stack: ScreenPoint; device: ScreenPoint; candle: ScreenPoint };
  /** RGBA of one canvas pixel (bottom-left origin, internal pixels), for the smoke test. */
  pixel(x: number, y: number): number[];
}

const COL = {
  black: 0x07070a,
  tallow: 0xe8c97a,
  felt: 0x1d3b26,
  bone: 0xe8e0cc,
  wood: 0x3a2416,
  brass: 0x9c7a3c,
  slate: 0x1b1d1f,
  chalk: 0xe9e6dc,
  glove: 0x3b2a20,
  bandage: 0xd9d0bb,
};

// The slate stands right behind the stack, so the stack is read against the chalk lines at the
// same depth; any gap between them would let perspective lift the lines above the chips.
const STACK = { x: 0.48, z: -0.1, r: 0.034, maxH: 0.33 };
const SLATE = { x: STACK.x, z: STACK.z - STACK.r - 0.012, w: 0.24, h: 0.38, base: 0.0 };
const CANDLE = { x: -0.46, z: -0.14, maxH: 0.24, r: 0.028 };
const MAN = { y: -0.3, z: 0.08 };
const MAN_HANDS = { x: 0.34, z: -0.6 };
const BOUNCE = { x: -0.16, y: 0.05, z: 0.32, share: 0.16 };
const MAX_CHIPS = 400;

export function createRoom(canvas: HTMLCanvasElement): Room {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const screen = createScreen(renderer, INTERNAL_HEIGHT);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(COL.black);
  scene.fog = new THREE.Fog(COL.black, 1.6, 3.2);

  const camera = new THREE.PerspectiveCamera(46, 16 / 9, 0.05, 20);
  const seat = new THREE.Vector3(0, 0.6, 0.86);
  const look = new THREE.Vector3(0, 0.1, -0.08);

  const mat = (color: number, rough = 0.85, metal = 0) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });

  // ---- table
  const table = new THREE.Group();
  const top = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.06, 1.3), mat(COL.wood, 0.7));
  top.position.set(0, -0.031, -0.15);
  const felt = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.05), mat(COL.felt, 0.95));
  felt.rotation.x = -Math.PI / 2;
  felt.position.set(0, 0.0005, -0.15);
  table.add(top, felt);
  scene.add(table);

  // ---- the House's man across the table: a still dark shape, two glints
  const man = new THREE.Group();
  // darker than any device, so a device always stands out against him; his face and hands are what read
  const coat = mat(0x121015, 1);
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.27, 0.75, 10), coat);
  torso.position.set(0, 0.18, -1.0);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), mat(0x3a2a22, 0.9));
  head.position.set(0, 0.66, -0.98);
  const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.1, 10), coat);
  hat.position.set(0, 0.79, -0.98);
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.012, 14), coat);
  brim.position.set(0, 0.74, -0.98);
  const glintMat = new THREE.MeshBasicMaterial({ color: COL.tallow });
  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.008, 6, 4), glintMat);
  const eyeR = eyeL.clone();
  eyeL.position.set(-0.038, 0.67, -0.885);
  eyeR.position.set(0.038, 0.67, -0.885);
  // his hands lie still on the far edge of the felt, either side of the device; they never move
  const manGlove = mat(COL.glove, 0.8);
  const hands: THREE.Object3D[] = [];
  for (const sx of [-1, 1]) {
    const h = new THREE.Group();
    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.022, 0.085), manGlove);
    palm.position.y = 0.011;
    h.add(palm);
    for (let i = 0; i < 4; i++) {
      const f = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.014, 0.06), manGlove);
      f.position.set(-0.027 + i * 0.018, 0.007, 0.068);
      h.add(f);
    }
    const thumb = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.014, 0.045), manGlove);
    thumb.position.set(-sx * 0.045, 0.007, 0.03);
    thumb.rotation.y = sx * 0.6;
    h.add(thumb);
    h.position.set(sx * MAN_HANDS.x, 0, MAN_HANDS.z);
    h.rotation.y = -sx * 0.25;
    hands.push(h);
  }
  man.add(torso, head, hat, brim, eyeL, eyeR);
  // seated low and hunched over the table, so his face sits at the top of the frame, above the device
  man.position.set(0, MAN.y, MAN.z);
  scene.add(...hands);
  scene.add(man);

  // ---- candle
  const candle = new THREE.Group();
  candle.position.set(CANDLE.x, 0, CANDLE.z);
  const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.012, 16), mat(COL.brass, 0.45, 0.6));
  dish.position.y = 0.006;
  // tallow glows a little from the flame inside it; lit only from above, the sides would read black
  const waxMat = new THREE.MeshStandardMaterial({ color: COL.tallow, roughness: 0.6, emissive: 0x8a5a20, emissiveIntensity: 0.55 });
  const wax = new THREE.Mesh(new THREE.CylinderGeometry(CANDLE.r, CANDLE.r * 1.05, 1, 12), waxMat);
  const wick = new THREE.Mesh(new THREE.CylinderGeometry(0.002, 0.002, 0.012, 4), mat(0x111111));
  const flameMat = new THREE.MeshBasicMaterial({ color: 0xffd27a });
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.009, 0.034, 8), flameMat);
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.006, 6, 4), new THREE.MeshBasicMaterial({ color: 0xfff4d8 }));
  const light = new THREE.PointLight(0xffb060, 2.2, 0, 2);
  candle.add(dish, wax, wick, flame, core, light);
  scene.add(candle);
  const ambient = new THREE.AmbientLight(0x6a5a8a, 0.06);
  scene.add(ambient);
  // The candle stands left of and behind the device, so every face turned to the player would be
  // black. This is its light thrown back off the felt in front of the device: it follows the flame,
  // dies with it, and falls off before it reaches the wall or the man.
  const bounce = new THREE.PointLight(0xc88a48, 0, 0.75, 2);
  bounce.position.set(BOUNCE.x, BOUNCE.y, BOUNCE.z);
  scene.add(bounce);

  // ---- slate with the two chalk lines, and the chip stack in front of it
  const slate = new THREE.Group();
  slate.position.set(SLATE.x, 0, SLATE.z);
  slate.rotation.y = -0.42; // faces the seat
  const board = new THREE.Mesh(new THREE.BoxGeometry(SLATE.w, SLATE.h, 0.012), mat(COL.slate, 0.95));
  board.position.y = SLATE.base + SLATE.h / 2;
  const slateFrame = new THREE.Mesh(new THREE.BoxGeometry(SLATE.w + 0.03, SLATE.h + 0.03, 0.008), mat(COL.wood, 0.8));
  slateFrame.position.set(0, SLATE.base + SLATE.h / 2, -0.006);
  const leg = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.3, 0.02), mat(COL.wood));
  leg.position.set(0, 0.14, -0.06);
  leg.rotation.x = 0.3;
  slate.add(slateFrame, board, leg);
  const chalkMat = new THREE.MeshBasicMaterial({ color: COL.chalk });
  const chalkDim = new THREE.MeshBasicMaterial({ color: 0xbdb9ae });
  // honest: one solid line; crooked: a dashed line with crosses. They differ in pattern, not only colour.
  const honestLine = new THREE.Mesh(new THREE.BoxGeometry(SLATE.w * 0.86, 0.006, 0.004), chalkMat);
  const crookedLine = new THREE.Group();
  const DASHES = 7;
  for (let i = 0; i < DASHES; i++) {
    const d = new THREE.Mesh(new THREE.BoxGeometry((SLATE.w * 0.86) / (DASHES * 1.7), 0.006, 0.004), chalkDim);
    d.position.x = -SLATE.w * 0.43 + ((i + 0.5) * SLATE.w * 0.86) / DASHES;
    crookedLine.add(d);
  }
  for (const s of [-1, 1]) {
    const x1 = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.004, 0.004), chalkDim);
    x1.rotation.z = Math.PI / 4;
    const x2 = x1.clone();
    x2.rotation.z = -Math.PI / 4;
    const cross = new THREE.Group();
    cross.add(x1, x2);
    cross.position.x = s * SLATE.w * 0.47;
    crookedLine.add(cross);
  }
  honestLine.position.z = 0.008;
  crookedLine.position.z = 0.008;
  slate.add(honestLine, crookedLine);
  scene.add(slate);

  const chipGeo = new THREE.CylinderGeometry(STACK.r, STACK.r, 1, 14);
  const chipTex = makeChipTexture();
  const chipMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: chipTex, roughness: 0.55 });
  const chips = new THREE.InstancedMesh(chipGeo, chipMat, MAX_CHIPS);
  chips.count = 0;
  chips.frustumCulled = false; // its bounding sphere would be computed while the stack is empty
  chips.position.set(STACK.x, 0, STACK.z);
  scene.add(chips);
  const tray = new THREE.Mesh(new THREE.CylinderGeometry(STACK.r * 1.5, STACK.r * 1.6, 0.008, 16), mat(COL.brass, 0.5, 0.5));
  tray.position.set(STACK.x, 0.004, STACK.z);
  scene.add(tray);

  // ---- your hand: a glove of segments, resting at the front left. Missing fingers are bandaged stumps.
  const hand = new THREE.Group();
  hand.position.set(-0.2, 0.012, 0.32);
  hand.rotation.y = 0.35;
  const gloveMat = mat(COL.glove, 0.8);
  const palm = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.024, 0.09), gloveMat);
  hand.add(palm);
  const fingers: { full: THREE.Object3D; stump: THREE.Object3D }[] = [];
  const bandMat = mat(COL.bandage, 0.9);
  const FINGER = [
    { x: -0.048, z: 0.0, a: 0.9, l: 0.05 }, // thumb
    { x: -0.03, z: -0.045, a: 0.12, l: 0.07 },
    { x: -0.01, z: -0.045, a: 0.03, l: 0.078 },
    { x: 0.01, z: -0.045, a: -0.05, l: 0.074 },
    { x: 0.03, z: -0.045, a: -0.14, l: 0.06 },
  ];
  for (const f of FINGER) {
    const pivot = new THREE.Group();
    pivot.position.set(f.x, 0, f.z);
    pivot.rotation.y = f.a;
    const full = new THREE.Mesh(new THREE.BoxGeometry(0.017, 0.018, f.l), gloveMat);
    full.position.z = -f.l / 2;
    const stump = new THREE.Mesh(new THREE.BoxGeometry(0.019, 0.02, 0.016), bandMat);
    stump.position.z = -0.008;
    stump.visible = false;
    pivot.add(full, stump);
    hand.add(pivot);
    fingers.push({ full, stump });
  }
  scene.add(hand);

  // ---- device
  let device: DeviceModel | null = null;
  const deviceHolder = new THREE.Group();
  scene.add(deviceHolder);
  const pickBox = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.5, 0.5), new THREE.MeshBasicMaterial({ visible: false }));
  pickBox.position.set(0, 0.2, 0);
  scene.add(pickBox);

  function setDevice(id: DeviceId): void {
    if (device && device.id === id) return;
    if (device) {
      deviceHolder.remove(device.root);
      device.dispose();
    }
    const d: DeviceModel = createDevice(id);
    device = d;
    deviceHolder.add(d.root);
    // small devices sit larger on the felt so their outcome reads from the chair
    deviceHolder.scale.setScalar(DEVICE_SCALE[id]);
    d.tool(null, false);
    d.rest(null);
  }

  // ---- tally scale (eased so the stack does not jump when it rescales)
  let unit = SLATE.h / 14;
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const sc = new THREE.Vector3();
  const pos = new THREE.Vector3();

  function layoutTally(f: RoomFrame): void {
    const lines = chalkLines(f.device, f.gaff, f.looks);
    const top = Math.max(12, f.hits + 2, lines.honest * 1.2, lines.crooked * 1.2);
    const want = STACK.maxH / top;
    unit += (want - unit) * Math.min(1, f.dt * 6);
    const n = Math.min(MAX_CHIPS, f.hits);
    chips.count = n;
    for (let i = 0; i < n; i++) {
      // a little wobble so it reads as a stack of chips, not a bar
      const wob = ((i * 7919) % 13) / 13 - 0.5;
      pos.set(wob * 0.004, 0.008 + unit * (i + 0.5), ((i * 104729) % 11) / 11 * 0.003);
      sc.set(1, unit * 0.86, 1);
      m4.compose(pos, q, sc);
      chips.setMatrixAt(i, m4);
    }
    chips.instanceMatrix.needsUpdate = true;
    // chalk lines: heights in chips, on the same scale as the stack, measured from the tray
    const y0 = 0.008 - SLATE.base;
    honestLine.position.y = y0 + lines.honest * unit;
    crookedLine.position.y = y0 + lines.crooked * unit;
    honestLine.visible = crookedLine.visible = true;
  }

  let wickShown = 1;
  function frame(f: RoomFrame): void {
    if (!device || device.id !== f.device) setDevice(f.device);
    const d = device!;
    // device pose
    if (f.tool) d.tool(f.tool.t, f.tool.positive);
    else d.tool(null, false);
    if (f.round) d.round(f.round.t, f.round.cosmetic, f.round.hit, f.round.index ?? 0);
    else d.rest(f.last);

    layoutTally(f);

    // candle: height is the wick left; under 15% it gutters; at 0 it dies
    wickShown += (f.wickFrac - wickShown) * Math.min(1, f.dt * 4);
    const h = 0.012 + CANDLE.maxH * Math.max(0, wickShown);
    wax.scale.y = h;
    wax.position.y = 0.012 + h / 2;
    wick.position.y = 0.012 + h + 0.006;
    const alive = f.wick > 0;
    const low = f.wickFrac < 0.15;
    const t = f.time;
    const wobble = 0.1 * Math.sin(t * 13.1) + 0.06 * Math.sin(t * 29.7 + 1.3) + 0.04 * Math.sin(t * 51.3 + 0.4);
    const flick = 0.82 + (f.reduceFlashing ? 0.2 : 1) * wobble;
    const gutter = low ? 0.55 + 0.45 * Math.max(0, Math.sin(t * 3.1) * Math.sin(t * 7.9 + 0.7)) : 1;
    flame.visible = core.visible = alive;
    flame.position.y = 0.012 + h + 0.026;
    core.position.y = 0.012 + h + 0.016;
    flame.scale.set(1, (0.85 + 0.3 * flick) * (low ? gutter : 1), 1);
    flame.rotation.z = 0.08 * Math.sin(t * 4.3) * (low ? 2 : 1);
    light.position.y = 0.012 + h + 0.03;
    light.intensity = alive ? 0.9 * flick * gutter * (0.7 + 0.3 * Math.min(1, f.wickFrac * 3)) : 0;
    bounce.intensity = light.intensity * BOUNCE.share;
    ambient.intensity = alive ? 0.05 : 0.012;
    waxMat.emissiveIntensity = alive ? 0.35 + 0.2 * flick * gutter : 0.04;
    // chalk catches the candle; in the dark it is gone with everything else
    const chalkLight = alive ? Math.min(1, 0.55 + 0.45 * flick * gutter) : 0.03;
    chalkMat.color.setHex(COL.chalk).multiplyScalar(chalkLight);
    chalkDim.color.setHex(0xbdb9ae).multiplyScalar(chalkLight);
    eyeL.visible = eyeR.visible = alive || Math.sin(t * 0.7) > 0.6;

    // hand: one stump per lost finger, from the little finger inward (the thumb goes last)
    const lost = Math.max(0, 5 - f.fingers);
    const order = [4, 3, 2, 1, 0];
    for (let i = 0; i < 5; i++) {
      const gone = order.indexOf(i) < lost;
      fingers[i]!.full.visible = !gone;
      fingers[i]!.stump.visible = gone;
    }
    hand.position.y = 0.012 + f.stampCharge * 0.04;

    // camera: a fixed seat; it leans toward the pointer and leans in while watching
    const lean = f.watching ? 1 : 0;
    const px = f.pointer.active ? f.pointer.nx : 0;
    const py = f.pointer.active ? f.pointer.ny : 0;
    const target = new THREE.Vector3(seat.x + px * 0.03, seat.y - lean * 0.05 + py * 0.015, seat.z - lean * 0.12);
    camera.position.lerp(target, Math.min(1, f.dt * 5));
    const lk = new THREE.Vector3(look.x + px * 0.06, look.y + py * 0.03, look.z);
    camera.lookAt(lk);

    screen.render(scene, camera);
  }

  function setRenderScale(s: number): void {
    screen.setRenderScale(s);
  }

  function resize(): void {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    screen.setSize(w, h);
    camera.aspect = w / h;
    // keep the table's width in view on tall or narrow screens
    camera.fov = w / h < 1.5 ? 46 * Math.min(1.45, 1.5 / (w / h)) : 46;
    camera.updateProjectionMatrix();
  }

  const ray = new THREE.Raycaster();
  function pickDevice(clientX: number, clientY: number): boolean {
    const r = canvas.getBoundingClientRect();
    return pickNdc(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
  }
  function pickNdc(nx: number, ny: number): boolean {
    ray.setFromCamera(new THREE.Vector2(nx, ny), camera);
    const targets: THREE.Object3D[] = [pickBox, ...(device ? device.pickables : [])];
    return ray.intersectObjects(targets, true).length > 0;
  }

  function project(p: THREE.Vector3): ScreenPoint {
    const v = p.clone().project(camera);
    const r = canvas.getBoundingClientRect();
    return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height, visible: v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1 };
  }

  function labels() {
    slate.updateMatrixWorld();
    const edge = new THREE.Vector3(SLATE.w * 0.5 + 0.01, 0, 0.01);
    const hp = slate.localToWorld(edge.clone().setY(honestLine.position.y));
    const cp = slate.localToWorld(edge.clone().setY(crookedLine.position.y));
    return {
      honest: project(hp),
      crooked: project(cp),
      stack: project(new THREE.Vector3(STACK.x, 0, STACK.z + 0.06)),
      device: project(new THREE.Vector3(0, 0.42, 0)),
      candle: project(new THREE.Vector3(CANDLE.x, 0, CANDLE.z + 0.08)),
    };
  }

  function pixel(x: number, y: number): number[] {
    const gl = renderer.getContext();
    const px = new Uint8Array(4);
    gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    return Array.from(px);
  }

  camera.position.copy(seat);
  camera.lookAt(look);
  resize();
  return { renderer, screen, setDevice, frame, resize, setRenderScale, pickDevice, pickNdc, labels, pixel };
}

function makeChipTexture(): THREE.Texture {
  // Bone chips with a dark engraved band and notches on the rim: they read by shape and marking.
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 16;
  const g = c.getContext('2d')!;
  g.fillStyle = '#e8e0cc';
  g.fillRect(0, 0, 64, 16);
  g.fillStyle = '#5a4a3a';
  g.fillRect(0, 6, 64, 4);
  for (let i = 0; i < 8; i++) {
    g.fillStyle = '#e8e0cc';
    g.fillRect(i * 8 + 2, 6, 3, 4);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
