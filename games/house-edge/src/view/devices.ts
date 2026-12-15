/* The seven gambling devices and their tools, built from simple shapes in code (spec section 7).
   Every pose is a pure function of its arguments (t, cosmetic, hit / positive): nothing here
   remembers the previous call except which meshes exist, so fast-watching can jump t in big steps.

   Call order the room can rely on:
     round()  hides any tool prop first (watching always shows the device itself);
     rest()   leaves the tool prop alone, so a tool reading can stay on the table while resting;
     tool()   shows the tool prop (t = null hides it and puts back anything it moved).

   Colour: black, tallow, felt green, bone, dark wood, tarnished brass. No red on any device:
   red belongs to the RIGGED stamp and to blood. Card hearts and diamonds are oxblood brown. */
import * as THREE from 'three';
import type { DeviceId } from '../rules';
import type { DeviceModel } from './types';

/* ---------- palette ---------- */
const C = {
  black: 0x101012,
  tallow: 0xd8b25a,
  felt: 0x1d4a2c,
  bone: 0xe6dcc2,
  wood: 0x3b2416,
  woodLight: 0x5a3a22,
  brass: 0x8f7c44,
  brassDark: 0x584a28,
  iron: 0x2b2b2e,
  leather: 0x3a1f12,
  oxblood: 0x5a2c1a,
  glass: 0xb8c8b0,
  violet: 0x8a5cff,
} as const;
const CSS = {
  black: '#121214',
  tallow: '#d8b25a',
  bone: '#ece3cb',
  brass: '#a08a4c',
  brassDark: '#584a28',
  oxblood: '#5e2a18',
  felt: '#1d4a2c',
  wood: '#3b2416',
} as const;

/* ---------- small maths: everything is a pure function of t ---------- */
const TAU = Math.PI * 2;
const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);
/** 0 before a, 1 after b, linear between. */
const seg = (t: number, a: number, b: number): number => clamp01((t - a) / (b - a));
const smooth = (x: number): number => x * x * (3 - 2 * x);
const easeOut = (x: number): number => 1 - (1 - x) * (1 - x);
const easeIn = (x: number): number => x * x;
const lerp = (a: number, b: number, x: number): number => a + (b - a) * x;
/** Integer hash to [0, 1): picks cosmetic variety (spin direction, shuffle order) without state. */
function hash01(n: number): number {
  let h = (n | 0) ^ 0x9e3779b9;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
/** A decaying bounce: |sin| arcs that shrink, 0 at x = 0 and settled (0) at x = 1. */
function bounce(x: number, n: number, h: number): number {
  if (x <= 0 || x >= 1) return 0;
  const k = x * n;
  const i = Math.floor(k);
  return h * Math.pow(0.45, i) * Math.sin((k - i) * Math.PI);
}

/* ---------- builders: everything made here is tracked and disposed together ---------- */
interface MatOpts {
  rough?: number;
  metal?: number;
  emissive?: number;
  emissiveIntensity?: number;
  map?: THREE.Texture | null;
  flat?: boolean;
  transparent?: boolean;
  opacity?: number;
  side?: THREE.Side;
}

class Kit {
  private readonly owned: { dispose(): void }[] = [];
  track<T extends { dispose(): void }>(x: T): T {
    this.owned.push(x);
    return x;
  }
  std(color: number, o: MatOpts = {}): THREE.MeshStandardMaterial {
    return this.track(
      new THREE.MeshStandardMaterial({
        color,
        roughness: o.rough ?? 0.75,
        metalness: o.metal ?? 0,
        emissive: o.emissive ?? 0x000000,
        emissiveIntensity: o.emissiveIntensity ?? 1,
        map: o.map ?? null,
        flatShading: o.flat ?? false,
        transparent: o.transparent ?? false,
        opacity: o.opacity ?? 1,
        side: o.side ?? THREE.FrontSide,
        depthWrite: !(o.transparent ?? false),
      }),
    );
  }
  brass(dark = false): THREE.MeshStandardMaterial {
    return this.std(dark ? C.brassDark : C.brass, { rough: 0.45, metal: 0.35 });
  }
  basic(color: number, o: { transparent?: boolean; opacity?: number; additive?: boolean; map?: THREE.Texture } = {}): THREE.MeshBasicMaterial {
    return this.track(
      new THREE.MeshBasicMaterial({
        color,
        map: o.map ?? null,
        transparent: o.transparent ?? false,
        opacity: o.opacity ?? 1,
        blending: o.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
        depthWrite: !(o.transparent ?? false),
      }),
    );
  }
  /** A small texture drawn in code at run time (no files). */
  canvas(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void): THREE.CanvasTexture {
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    const g = cv.getContext('2d')!;
    draw(g, w, h);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return this.track(tex);
  }
  geo<T extends THREE.BufferGeometry>(g: T): T {
    return this.track(g);
  }
  mesh(
    geo: THREE.BufferGeometry,
    mat: THREE.Material | THREE.Material[],
    parent: THREE.Object3D,
    pos: readonly [number, number, number] = [0, 0, 0],
    rot: readonly [number, number, number] = [0, 0, 0],
  ): THREE.Mesh {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(pos[0], pos[1], pos[2]);
    m.rotation.set(rot[0], rot[1], rot[2]);
    parent.add(m);
    return m;
  }
  group(parent: THREE.Object3D, pos: readonly [number, number, number] = [0, 0, 0]): THREE.Group {
    const g = new THREE.Group();
    g.position.set(pos[0], pos[1], pos[2]);
    parent.add(g);
    return g;
  }
  /** Cylinder whose axis runs between two points (rods, arms, strings). Unit length, scaled. */
  rod(r: number, mat: THREE.Material, parent: THREE.Object3D, seg = 6): THREE.Mesh {
    const m = this.mesh(this.geo(new THREE.CylinderGeometry(r, r, 1, seg, 1)), mat, parent);
    return m;
  }
  dispose(): void {
    for (const x of this.owned) x.dispose();
    this.owned.length = 0;
  }
}

const UP = new THREE.Vector3(0, 1, 0);
const tmpA = new THREE.Vector3();
const tmpB = new THREE.Vector3();
/** Stretches a unit rod (from Kit.rod) between two points in its parent's space. */
function rodBetween(m: THREE.Object3D, a: THREE.Vector3Like, b: THREE.Vector3Like): void {
  tmpA.set(a.x, a.y, a.z);
  tmpB.set(b.x, b.y, b.z);
  const len = tmpA.distanceTo(tmpB);
  m.position.copy(tmpA).add(tmpB).multiplyScalar(0.5);
  m.scale.set(1, Math.max(len, 1e-4), 1);
  tmpB.sub(tmpA).normalize();
  m.quaternion.setFromUnitVectors(UP, tmpB);
}

/** What each builder returns; createDevice adds the id and dispose. */
interface Parts {
  root: THREE.Object3D;
  round(t: number, cosmetic: number, hit: boolean, variant?: number): void;
  rest(last: null | { cosmetic: number; hit: boolean }): void;
  tool(t: number | null, positive: boolean): void;
}

/** Shared arrival of a tool prop: slides in from the right and settles by t = 0.2. */
function toolArrive(t: number): number {
  return smooth(seg(t, 0, 0.2));
}

/* ======================================================================================
   COIN. Hit = heads (pays the House). Heads carries a raised black boss with a bone skull;
   tails is plain brass with a sunk numeral. A brass flipper flicks it; it spins and lands.
   Tool: the scale. The coin on one pan against a reference weight; positive tips heavy.
   ====================================================================================== */
const COIN_R = 0.036;
const COIN_H = 0.006;

function drawSkull(g: CanvasRenderingContext2D, cx: number, cy: number, s: number, bone: string, dark: string): void {
  g.fillStyle = bone;
  g.beginPath();
  g.arc(cx, cy - 0.1 * s, 0.42 * s, Math.PI * 0.9, Math.PI * 2.1);
  g.lineTo(cx + 0.3 * s, cy + 0.42 * s);
  g.lineTo(cx - 0.3 * s, cy + 0.42 * s);
  g.closePath();
  g.fill();
  g.fillStyle = dark;
  for (const dx of [-0.17, 0.17]) {
    g.beginPath();
    g.ellipse(cx + dx * s, cy + 0.02 * s, 0.12 * s, 0.14 * s, 0, 0, TAU);
    g.fill();
  }
  g.beginPath();
  g.moveTo(cx, cy + 0.15 * s);
  g.lineTo(cx - 0.06 * s, cy + 0.27 * s);
  g.lineTo(cx + 0.06 * s, cy + 0.27 * s);
  g.closePath();
  g.fill();
  g.lineWidth = Math.max(1, 0.04 * s);
  g.strokeStyle = dark;
  for (let i = -2; i <= 2; i++) {
    g.beginPath();
    g.moveTo(cx + i * 0.1 * s, cy + 0.32 * s);
    g.lineTo(cx + i * 0.1 * s, cy + 0.43 * s);
    g.stroke();
  }
}

function buildCoinMesh(k: Kit, parent: THREE.Object3D): THREE.Group {
  const brassFace = k.canvas(128, 128, (g, w) => {
    g.fillStyle = CSS.brass;
    g.fillRect(0, 0, w, w);
    g.strokeStyle = CSS.brassDark;
    g.lineWidth = 5;
    g.beginPath();
    g.arc(64, 64, 56, 0, TAU);
    g.stroke();
  });
  const tailsFace = k.canvas(128, 128, (g, w) => {
    g.fillStyle = CSS.brass;
    g.fillRect(0, 0, w, w);
    g.strokeStyle = CSS.brassDark;
    g.lineWidth = 5;
    g.beginPath();
    g.arc(64, 64, 56, 0, TAU);
    g.stroke();
    g.fillStyle = '#3a2c12';
    g.font = 'bold 86px Georgia, serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('1', 64, 70);
  });
  const skullFace = k.canvas(128, 128, (g, w) => {
    g.fillStyle = CSS.black;
    g.fillRect(0, 0, w, w);
    drawSkull(g, 64, 60, 100, CSS.bone, CSS.black);
  });
  const side = k.brass();
  const coin = new THREE.Group();
  parent.add(coin);
  const body = k.mesh(k.geo(new THREE.CylinderGeometry(COIN_R, COIN_R, COIN_H, 24)), [
    side,
    k.std(0xffffff, { map: brassFace, rough: 0.5, metal: 0.3 }),
    k.std(0xffffff, { map: tailsFace, rough: 0.5, metal: 0.3 }),
  ], coin);
  // The raised boss on the heads side: the emblem stands proud of the face.
  const boss = k.mesh(k.geo(new THREE.CylinderGeometry(COIN_R * 0.68, COIN_R * 0.68, 0.0035, 20)), [
    k.std(C.black, { rough: 0.6 }),
    k.std(0xffffff, { map: skullFace, rough: 0.6 }),
    k.std(C.black),
  ], coin, [0, COIN_H / 2 + 0.0017, 0]);
  // Texture "up" (canvas top) should point away from the player when the coin lies flat.
  body.rotation.y = Math.PI / 2;
  boss.rotation.y = Math.PI / 2;
  return coin;
}

/** Orientation of a coin lying flat: heads up (rx = 0) or tails up (rx = pi). */
function coinFlat(coin: THREE.Object3D, heads: boolean): void {
  coin.rotation.set(heads ? 0 : Math.PI, 0, 0);
}

function buildCoin(k: Kit): Parts {
  const root = new THREE.Group();
  const brass = k.brass();
  const dark = k.brass(true);
  const wood = k.std(C.wood, { rough: 0.85 });

  // Flipper: a wooden block, a brass hinge and a brass plate that snaps up.
  const FX = -0.15;
  k.mesh(k.geo(new THREE.BoxGeometry(0.06, 0.024, 0.07)), wood, root, [FX, 0.012, 0]);
  k.mesh(k.geo(new THREE.CylinderGeometry(0.006, 0.006, 0.07, 8)), dark, root, [FX + 0.02, 0.026, 0], [Math.PI / 2, 0, 0]);
  const plate = k.group(root, [FX + 0.02, 0.026, 0]);
  k.mesh(k.geo(new THREE.BoxGeometry(0.1, 0.004, 0.06)), brass, plate, [0.05, 0.003, 0]);
  const spring = k.rod(0.0045, brass, root);
  const coin = buildCoinMesh(k, root);
  const ON_PLATE = new THREE.Vector3(FX + 0.075, 0.026 + 0.008, 0);
  const LAND = new THREE.Vector3(0.06, COIN_H / 2, 0.08);

  const tip = new THREE.Vector3();
  function plateAngle(a: number): void {
    plate.rotation.z = a;
    tip.set(0.07 * Math.cos(a), 0.07 * Math.sin(a), 0).add(plate.position);
    rodBetween(spring, { x: FX + 0.08, y: 0.0, z: 0 }, tip);
  }

  // Tool: a balance scale with a needle and dial.
  const tool = k.group(root);
  tool.name = 'tool';
  const SX = 0.06;
  const PIVOT_Y = 0.2;
  k.mesh(k.geo(new THREE.CylinderGeometry(0.035, 0.045, 0.014, 12)), wood, tool, [SX, 0.007, -0.04]);
  k.mesh(k.geo(new THREE.CylinderGeometry(0.006, 0.008, PIVOT_Y, 8)), brass, tool, [SX, PIVOT_Y / 2, -0.04]);
  const dial = k.canvas(64, 32, (g) => {
    g.fillStyle = CSS.bone;
    g.beginPath();
    g.arc(32, 32, 31, Math.PI, 0);
    g.fill();
    g.strokeStyle = CSS.black;
    g.lineWidth = 2;
    for (let i = -3; i <= 3; i++) {
      const a = -Math.PI / 2 + i * 0.25;
      g.beginPath();
      g.moveTo(32 + Math.cos(a) * 31, 32 + Math.sin(a) * 31);
      g.lineTo(32 + Math.cos(a) * (i === 0 ? 14 : 22), 32 + Math.sin(a) * (i === 0 ? 14 : 22));
      g.stroke();
    }
  });
  k.mesh(k.geo(new THREE.PlaneGeometry(0.08, 0.04)), k.std(0xffffff, { map: dial, transparent: true }), tool, [SX, PIVOT_Y + 0.045, -0.045]);
  const beam = k.group(tool, [SX, PIVOT_Y, -0.035]);
  const ARM = 0.11;
  k.mesh(k.geo(new THREE.BoxGeometry(ARM * 2 + 0.01, 0.008, 0.008)), brass, beam);
  k.mesh(k.geo(new THREE.BoxGeometry(0.004, 0.06, 0.003)), k.std(C.black), beam, [0, 0.03, 0.006]);
  const pans: THREE.Group[] = [];
  const strings: THREE.Mesh[] = [];
  for (let i = 0; i < 2; i++) {
    const pan = k.group(tool);
    k.mesh(k.geo(new THREE.CylinderGeometry(0.045, 0.035, 0.006, 16)), brass, pan);
    pans.push(pan);
    strings.push(k.rod(0.0018, dark, tool, 4));
  }
  const toolCoin = buildCoinMesh(k, pans[0]!);
  toolCoin.position.set(0, 0.003 + COIN_H / 2, 0);
  const weight = k.group(pans[1]!);
  k.mesh(k.geo(new THREE.CylinderGeometry(0.022, 0.022, 0.02, 12)), dark, weight, [0, 0.013, 0]);
  k.mesh(k.geo(new THREE.SphereGeometry(0.008, 8, 6)), dark, weight, [0, 0.028, 0]);

  const end = new THREE.Vector3();
  function beamPose(theta: number): void {
    beam.rotation.z = theta;
    for (let i = 0; i < 2; i++) {
      const sx = i === 0 ? -ARM : ARM;
      end.set(sx * Math.cos(theta), sx * Math.sin(theta), 0).add(beam.position);
      pans[i]!.position.set(end.x, end.y - 0.12, end.z);
      rodBetween(strings[i]!, end, { x: end.x, y: end.y - 0.12, z: end.z });
    }
  }

  let toolOn = false;
  function hideTool(): void {
    toolOn = false;
    tool.visible = false;
    coin.visible = true;
  }
  hideTool();

  const parts: Parts = {
    root,
    round(t, _cosmetic, hit, variant = 0) {
      hideTool();
      // the round index varies the flick (arc height, turns, wobble), never the face or the landing
      const vh = hash01(variant * 17 + 3);
      const heads = hit; // cosmetic 0 = heads, 1 = tails: the hit decides, and they always agree
      // Plate: a slight press, a snap, then back down.
      const press = seg(t, 0, 0.14);
      const snap = seg(t, 0.14, 0.18);
      const back = smooth(seg(t, 0.22, 0.45));
      plateAngle(-0.06 * press * (1 - snap) + 0.75 * snap * (1 - back));
      const s = seg(t, 0.16, 0.5);
      const land = seg(t, 0.5, 0.66);
      if (s <= 0) {
        coin.position.copy(ON_PLATE);
        coin.position.y -= 0.004 * press;
        coinFlat(coin, true);
        return;
      }
      coin.position.set(
        lerp(ON_PLATE.x, LAND.x, s),
        lerp(ON_PLATE.y, LAND.y, s) + 4 * (0.17 + 0.07 * vh) * s * (1 - s) + bounce(land, 2, 0.012 + 0.012 * hash01(variant * 5 + 1)),
        lerp(ON_PLATE.z, LAND.z, s),
      );
      const turns = 4 + Math.floor(vh * 3);
      const spin = (1 - easeOut(s)) * turns * TAU;
      const wobble = (0.22 + 0.26 * hash01(variant * 11 + 7)) * (1 - land) * Math.sin(land * Math.PI * 4) * (land > 0 ? 1 : 0);
      coin.rotation.set((heads ? 0 : Math.PI) + spin, 0, wobble);
    },
    rest(last) {
      plateAngle(0);
      if (!last) {
        coin.position.copy(ON_PLATE);
        coinFlat(coin, true);
      } else {
        coin.position.copy(LAND);
        coinFlat(coin, last.hit);
      }
      coin.visible = !toolOn;
    },
    tool(t, positive) {
      if (t === null) {
        hideTool();
        return;
      }
      toolOn = true;
      tool.visible = true;
      coin.visible = false;
      tool.position.x = 0.4 * (1 - toolArrive(t));
      const drop = smooth(seg(t, 0.2, 0.32));
      toolCoin.visible = t >= 0.2;
      toolCoin.position.y = 0.003 + COIN_H / 2 + 0.1 * (1 - drop);
      coinFlat(toolCoin, true);
      const target = positive ? 0.26 : 0;
      let theta: number;
      if (t < 0.32) theta = -0.18;
      else {
        const u = seg(t, 0.32, 0.6);
        const settle = 1 - seg(t, 0.5, 0.6);
        theta = target + (-0.18 - target) * Math.exp(-3 * u) * Math.cos(u * 9) * settle;
      }
      beamPose(theta);
    },
  };
  parts.rest(null);
  return parts;
}

/* ======================================================================================
   DIE. Hit = a six. `cosmetic` is the face on top (1..6). A leather cup on a brass arm
   rattles, tips, and the die tumbles out to land with that face up, near the player.
   Tool: the float test. A glass of salt water; a loaded die settles six-up again and again.
   ====================================================================================== */
const DIE = 0.046;
/** BoxGeometry material order is +x, -x, +y, -y, +z, -z. Opposite faces sum to seven. */
const DIE_FACES = [3, 4, 1, 6, 2, 5] as const;
const PIPS: Record<number, [number, number][]> = {
  1: [[0, 0]],
  2: [[-1, -1], [1, 1]],
  3: [[-1, -1], [0, 0], [1, 1]],
  4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
  5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]],
  6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]],
};

function dieMaterials(k: Kit): THREE.Material[] {
  return DIE_FACES.map((n) =>
    k.std(0xffffff, {
      rough: 0.55,
      map: k.canvas(64, 64, (g, w) => {
        g.fillStyle = CSS.bone;
        g.fillRect(0, 0, w, w);
        g.strokeStyle = '#a89c80';
        g.lineWidth = 4;
        g.strokeRect(1, 1, w - 2, w - 2);
        g.fillStyle = CSS.black;
        for (const [px, py] of PIPS[n]!) {
          g.beginPath();
          g.arc(32 + px * 17, 32 + py * 17, n === 1 ? 10 : 7, 0, TAU);
          g.fill();
        }
      }),
    }),
  );
}

const _qa = new THREE.Quaternion();
const _qb = new THREE.Quaternion();
const _n6 = new THREE.Vector3();
/**
 * How a die lies at rest with face `n` up, as the player sees it: the six is turned to the back
 * (so a non-six never shows six pips toward the player), the one faces them, plus a small jitter.
 */
function dieRest(q: THREE.Quaternion, n: number, jitter: number): THREE.Quaternion {
  dieFaceUp(q, n, 0);
  let yaw = 0;
  if (n !== 1 && n !== 6) {
    _n6.set(0, -1, 0).applyQuaternion(q);
    yaw = Math.PI - Math.atan2(_n6.x, _n6.z);
  }
  _qb.setFromAxisAngle(UP, yaw + jitter);
  return q.premultiply(_qb);
}
const _axis = new THREE.Vector3();
/** Orientation that puts face `n` on top, then turns it by `yaw` about the vertical. */
const _euler = new THREE.Euler();
function dieFaceUp(q: THREE.Quaternion, n: number, yaw: number): THREE.Quaternion {
  const e = _euler;
  if (n === 6) e.set(Math.PI, 0, 0);
  else if (n === 2) e.set(-Math.PI / 2, 0, 0);
  else if (n === 5) e.set(Math.PI / 2, 0, 0);
  else if (n === 3) e.set(0, 0, Math.PI / 2);
  else if (n === 4) e.set(0, 0, -Math.PI / 2);
  else e.set(0, 0, 0);
  q.setFromEuler(e);
  _qa.setFromAxisAngle(UP, yaw);
  return q.premultiply(_qa);
}

function buildDie(k: Kit): Parts {
  const root = new THREE.Group();
  const brass = k.brass();
  const dark = k.brass(true);
  const leather = k.std(C.leather, { rough: 0.9, side: THREE.DoubleSide });
  const dieGeo = k.geo(new THREE.BoxGeometry(DIE, DIE, DIE));
  const dieMats = dieMaterials(k);
  const die = k.mesh(dieGeo, dieMats, root);

  // The cup hangs on a brass yoke at the back and tips toward the player.
  const P = new THREE.Vector3(-0.03, 0.058, -0.085);
  const woodMat = k.std(C.wood, { rough: 0.85 });
  for (const sx of [-1, 1]) {
    k.mesh(k.geo(new THREE.BoxGeometry(0.026, 0.012, 0.04)), woodMat, root, [P.x + sx * 0.062, 0.006, P.z]);
    k.mesh(k.geo(new THREE.CylinderGeometry(0.0055, 0.0065, P.y + 0.008, 8)), brass, root, [P.x + sx * 0.062, (P.y + 0.008) / 2, P.z]);
    k.mesh(k.geo(new THREE.CylinderGeometry(0.0045, 0.0045, 0.024, 8)), dark, root, [P.x + sx * 0.05, P.y, P.z], [0, 0, Math.PI / 2]);
  }
  const cup = k.group(root, [P.x, P.y, P.z]);
  const CUP_H = 0.085;
  const CUP_B = -0.028;
  k.mesh(k.geo(new THREE.CylinderGeometry(0.043, 0.037, CUP_H, 14, 1, true)), leather, cup, [0, CUP_B + CUP_H / 2, 0]);
  k.mesh(k.geo(new THREE.CircleGeometry(0.037, 14)), leather, cup, [0, CUP_B + 0.001, 0], [Math.PI / 2, 0, 0]);
  k.mesh(k.geo(new THREE.TorusGeometry(0.043, 0.004, 4, 14)), brass, cup, [0, CUP_B + CUP_H, 0], [Math.PI / 2, 0, 0]);
  k.mesh(k.geo(new THREE.TorusGeometry(0.04, 0.003, 4, 14)), brass, cup, [0, 0, 0], [Math.PI / 2, 0, 0]);

  const LAND = new THREE.Vector3(0.035, DIE / 2, 0.085);
  const q = new THREE.Quaternion();
  const qFinal = new THREE.Quaternion();
  const qSix = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const ground = new THREE.Vector3();

  /** Root-space position of a point given in the cup's frame at tip angle a (about x). */
  function cupPoint(a: number, lx: number, ly: number, out: THREE.Vector3): THREE.Vector3 {
    return out.set(P.x + lx, P.y + ly * Math.cos(a), P.z + ly * Math.sin(a));
  }
  function cupAngle(t: number): number {
    const shake = 0.12 * Math.sin(t * 70) * seg(t, 0.02, 0.08) * (1 - seg(t, 0.24, 0.28));
    const tip = smooth(seg(t, 0.28, 0.4)) * (1 - smooth(seg(t, 0.62, 0.82)));
    return shake + 1.9 * tip;
  }
  const EXIT_T = 0.37;
  const exitPos = cupPoint(1.9 * smooth(seg(EXIT_T, 0.28, 0.4)), 0, CUP_B + CUP_H, new THREE.Vector3());

  // Tool: a glass of salt water.
  const tool = k.group(root);
  tool.name = 'tool';
  const GX = 0.065;
  const GZ = 0.08;
  const glassMat = k.std(C.glass, { transparent: true, opacity: 0.18, rough: 0.1, side: THREE.DoubleSide });
  k.mesh(k.geo(new THREE.CylinderGeometry(0.058, 0.054, 0.15, 16, 1, true)), glassMat, tool, [GX, 0.075, GZ]);
  k.mesh(k.geo(new THREE.CylinderGeometry(0.054, 0.054, 0.01, 16)), k.std(C.glass, { transparent: true, opacity: 0.35, rough: 0.1 }), tool, [GX, 0.005, GZ]);
  const water = k.std(0x58806a, { transparent: true, opacity: 0.5, rough: 0.2, emissive: 0x0c1a12 });
  k.mesh(k.geo(new THREE.CylinderGeometry(0.055, 0.052, 0.1, 16, 1, true)), water, tool, [GX, 0.06, GZ]);
  const surface = k.mesh(k.geo(new THREE.CircleGeometry(0.055, 16)), k.std(0x7a9a80, { transparent: true, opacity: 0.3, rough: 0.1, emissive: 0x203028 }), tool, [GX, 0.11, GZ], [-Math.PI / 2, 0, 0]);
  const toolDie = k.mesh(dieGeo, dieMats, tool);
  toolDie.scale.setScalar(0.85);

  let toolOn = false;
  function hideTool(): void {
    toolOn = false;
    tool.visible = false;
    die.visible = true;
  }
  hideTool();

  const parts: Parts = {
    root,
    round(t, cosmetic, hit, variant = 0) {
      hideTool();
      const face = hit ? 6 : Math.min(5, Math.max(1, Math.round(cosmetic)));
      const a = cupAngle(t);
      cup.rotation.x = a;
      dieRest(qFinal, face, 0.35 * (hash01(face * 31 + 5) - 0.5));
      if (t < EXIT_T) {
        // Rattling inside the cup.
        cupPoint(a, 0.004 * Math.sin(t * 90), CUP_B + DIE / 2 + 0.008 * Math.abs(Math.sin(t * 55)), die.position);
        die.quaternion.setFromEuler(euler.set(0.15 * Math.sin(t * 50) + a, t * 23, 0.1 * Math.sin(t * 37)));
        return;
      }
      const s = seg(t, EXIT_T, 0.62);
      const fly = seg(t, EXIT_T, 0.47);
      const roll = seg(t, 0.47, 0.62);
      // A short arc out of the cup mouth, then rolling bounces to the landing spot.
      ground.lerpVectors(exitPos, LAND, 0.45);
      ground.y = DIE / 2;
      if (fly < 1) {
        die.position.lerpVectors(exitPos, ground, fly);
        die.position.y = lerp(exitPos.y, DIE / 2, easeIn(fly)) + 0.02 * Math.sin(fly * Math.PI);
      } else {
        die.position.lerpVectors(ground, LAND, easeOut(roll));
        die.position.y = DIE / 2 + bounce(roll, 3, 0.022);
      }
      // the round index varies the tumble's axis and length; it unwinds to the same resting face
      _axis.set(1, 0, 0.6 * hash01(variant * 13 + 2) - 0.2).normalize();
      _qb.setFromAxisAngle(_axis, (1 - easeOut(s)) * (2.5 + 2 * hash01(variant * 7 + 9)) * Math.PI);
      q.copy(qFinal).premultiply(_qb);
      die.quaternion.copy(q);
    },
    rest(last) {
      cup.rotation.x = 0;
      if (!last) {
        cupPoint(0, 0, CUP_B + DIE / 2, die.position);
        dieFaceUp(die.quaternion, 1, 0.3);
      } else {
        const face = last.hit ? 6 : Math.min(5, Math.max(1, Math.round(last.cosmetic)));
        die.position.copy(LAND);
        dieRest(die.quaternion, face, 0.35 * (hash01(face * 31 + 5) - 0.5));
      }
      die.visible = !toolOn;
    },
    tool(t, positive) {
      if (t === null) {
        hideTool();
        return;
      }
      toolOn = true;
      tool.visible = true;
      die.visible = false;
      tool.position.x = 0.4 * (1 - toolArrive(t));
      const drop = seg(t, 0.2, 0.3);
      const FLOAT_Y = 0.105;
      const bob = 0.004 * Math.sin(t * 25);
      toolDie.visible = t >= 0.2;
      toolDie.position.set(GX, lerp(0.26, FLOAT_Y, easeIn(drop)) + (drop >= 1 ? bob : 0), GZ);
      // Turning freely: a slow tumble about a tilted axis.
      dieFaceUp(_qb, 2, 0.4); // (uses _qa itself, so set the tumble after it)
      _axis.set(0.6, 0.3, 0.75).normalize();
      _qa.setFromAxisAngle(_axis, 0.7 + t * 7.5);
      const free = _qb.premultiply(_qa);
      if (!positive || t < 0.45) {
        toolDie.quaternion.copy(free);
      } else {
        // Loaded: the heavy side swings down; six comes up, tips, and comes back up.
        const settle = smooth(seg(t, 0.45, 0.6));
        const sixUp = dieFaceUp(qSix, 6, 0.35);
        const tipAway = 0.3 * Math.pow(Math.max(0, Math.sin((t - 0.6) * 18)), 3) * seg(t, 0.6, 0.62);
        _qa.setFromAxisAngle(_axis.set(1, 0, 0), tipAway);
        sixUp.premultiply(_qa);
        toolDie.quaternion.slerpQuaternions(free, sixUp, settle);
      }
      surface.position.y = 0.11 + (drop >= 1 ? 0.002 * Math.sin(t * 30) : 0);
    },
  };
  parts.rest(null);
  return parts;
}

/* ======================================================================================
   CARDS (high card). Hit = a ten or a face card. cosmetic 0..51: rank = i % 13 (0 ace .. 9 ten,
   10 J, 11 Q, 12 K), suit = floor(i / 13) (spades, hearts, diamonds, clubs). A shoe deals one
   card; a brass paddle pushes it out and it flips face up. Hearts and diamonds are oxblood brown.
   Tool: the UV lamp. Under violet light, marked backs show glowing ink.
   ====================================================================================== */
const CARD_W = 0.074;
const CARD_L = 0.104;
const CARD_T = 0.0016;
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'] as const;

function drawSuit(g: CanvasRenderingContext2D, suit: number, cx: number, cy: number, s: number): void {
  g.beginPath();
  if (suit === 1) {
    // heart
    g.moveTo(cx, cy + 0.45 * s);
    g.bezierCurveTo(cx - 0.6 * s, cy, cx - 0.5 * s, cy - 0.5 * s, cx, cy - 0.2 * s);
    g.bezierCurveTo(cx + 0.5 * s, cy - 0.5 * s, cx + 0.6 * s, cy, cx, cy + 0.45 * s);
    g.fill();
  } else if (suit === 2) {
    g.moveTo(cx, cy - 0.5 * s);
    g.lineTo(cx + 0.36 * s, cy);
    g.lineTo(cx, cy + 0.5 * s);
    g.lineTo(cx - 0.36 * s, cy);
    g.closePath();
    g.fill();
  } else if (suit === 0) {
    g.moveTo(cx, cy - 0.5 * s);
    g.bezierCurveTo(cx + 0.6 * s, cy - 0.05 * s, cx + 0.5 * s, cy + 0.42 * s, cx, cy + 0.15 * s);
    g.bezierCurveTo(cx - 0.5 * s, cy + 0.42 * s, cx - 0.6 * s, cy - 0.05 * s, cx, cy - 0.5 * s);
    g.fill();
    g.beginPath();
    g.moveTo(cx, cy + 0.05 * s);
    g.lineTo(cx + 0.15 * s, cy + 0.5 * s);
    g.lineTo(cx - 0.15 * s, cy + 0.5 * s);
    g.closePath();
    g.fill();
  } else {
    for (const [dx, dy] of [[0, -0.22], [-0.22, 0.08], [0.22, 0.08]] as const) {
      g.beginPath();
      g.arc(cx + dx * s, cy + dy * s, 0.19 * s, 0, TAU);
      g.fill();
    }
    g.beginPath();
    g.moveTo(cx, cy);
    g.lineTo(cx + 0.14 * s, cy + 0.5 * s);
    g.lineTo(cx - 0.14 * s, cy + 0.5 * s);
    g.closePath();
    g.fill();
  }
}

function drawCardFace(g: CanvasRenderingContext2D, w: number, h: number, index: number): void {
  const rank = index % 13;
  const suit = Math.floor(index / 13);
  const ink = suit === 1 || suit === 2 ? CSS.oxblood : CSS.black;
  const court = rank >= 10;
  g.fillStyle = CSS.bone;
  g.fillRect(0, 0, w, h);
  g.strokeStyle = '#8a7e64';
  g.lineWidth = 2;
  g.strokeRect(1, 1, w - 2, h - 2);
  if (court) {
    // Court cards: a double brass frame and a crown over the letter.
    g.strokeStyle = CSS.brass;
    g.lineWidth = 5;
    g.strokeRect(16, 14, w - 32, h - 28);
    g.lineWidth = 2;
    g.strokeStyle = ink;
    g.strokeRect(22, 20, w - 44, h - 40);
    g.fillStyle = CSS.brass;
    g.beginPath();
    const cx = w / 2;
    g.moveTo(cx - 18, 46);
    g.lineTo(cx - 18, 32);
    g.lineTo(cx - 9, 40);
    g.lineTo(cx, 28);
    g.lineTo(cx + 9, 40);
    g.lineTo(cx + 18, 32);
    g.lineTo(cx + 18, 46);
    g.closePath();
    g.fill();
  }
  g.fillStyle = ink;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const label = RANKS[rank]!;
  g.font = `bold ${label.length > 1 ? 50 : 60}px Georgia, serif`;
  g.fillText(label, w / 2, court ? h / 2 + 6 : h / 2 - 10);
  if (!court) drawSuit(g, suit, w / 2, h / 2 + 38, 34);
  else drawSuit(g, suit, w / 2, h - 36, 20);
  // Corner indices, top-left and (turned) bottom-right.
  g.font = 'bold 18px Georgia, serif';
  g.fillText(label, 11, 13);
  drawSuit(g, suit, 11, 30, 12);
  g.save();
  g.translate(w, h);
  g.rotate(Math.PI);
  g.fillText(label, 11, 13);
  drawSuit(g, suit, 11, 30, 12);
  g.restore();
}

function drawCardBack(g: CanvasRenderingContext2D, w: number, h: number): void {
  g.fillStyle = '#16261c';
  g.fillRect(0, 0, w, h);
  g.strokeStyle = CSS.tallow;
  g.lineWidth = 3;
  g.strokeRect(4, 4, w - 8, h - 8);
  g.strokeStyle = '#3c5a40';
  g.lineWidth = 2;
  for (let i = -h; i < w + h; i += 10) {
    g.beginPath();
    g.moveTo(i, 8);
    g.lineTo(i + h, h - 8);
    g.moveTo(i + h, 8);
    g.lineTo(i, h - 8);
    g.stroke();
  }
}

function buildCards(k: Kit): Parts {
  const root = new THREE.Group();
  const brass = k.brass();
  const dark = k.brass(true);
  const wood = k.std(C.wood, { rough: 0.85 });
  const edge = k.std(C.bone, { rough: 0.8 });
  const backTex = k.canvas(64, 90, drawCardBack);
  const back = k.std(0xffffff, { map: backTex, rough: 0.8 });
  const faces = new Map<number, THREE.Material>();
  const faceMat = (i: number): THREE.Material => {
    let m = faces.get(i);
    if (!m) {
      m = k.std(0xffffff, { map: k.canvas(96, 136, (g, w, h) => drawCardFace(g, w, h, i)), rough: 0.75 });
      faces.set(i, m);
    }
    return m;
  };
  const cardGeo = k.geo(new THREE.BoxGeometry(CARD_W, CARD_T, CARD_L));
  const cardMats: THREE.Material[] = [edge, edge, faceMat(0), back, edge, edge];
  const card = k.mesh(cardGeo, cardMats, root);

  // The shoe: a dark wooden box, open at its right end and low at the front so its slanted
  // stack of card backs shows; a brass paddle on a post pushes one card out.
  const shoe = k.group(root, [-0.15, 0, -0.04]);
  shoe.rotation.y = 0.45;
  k.mesh(k.geo(new THREE.BoxGeometry(0.11, 0.012, 0.12)), wood, shoe, [0, 0.006, 0]);
  k.mesh(k.geo(new THREE.BoxGeometry(0.11, 0.022, 0.01)), wood, shoe, [0, 0.022, 0.055]);
  k.mesh(k.geo(new THREE.BoxGeometry(0.11, 0.06, 0.01)), wood, shoe, [0, 0.036, -0.055]);
  k.mesh(k.geo(new THREE.BoxGeometry(0.012, 0.07, 0.12)), wood, shoe, [-0.05, 0.041, 0]);
  k.mesh(k.geo(new THREE.BoxGeometry(0.004, 0.014, 0.12)), brass, shoe, [0.056, 0.014, 0]);
  k.mesh(k.geo(new THREE.BoxGeometry(0.1, 0.03, 0.098)), [edge, edge, back, back, edge, edge], shoe, [-0.002, 0.03, 0], [0, 0, -0.28]);
  const post = new THREE.Vector3(-0.07, 0, 0.075);
  k.mesh(k.geo(new THREE.CylinderGeometry(0.006, 0.008, 0.05, 8)), brass, root, [post.x, 0.025, post.z]);
  const arm = k.group(root, [post.x, 0.01, post.z]);
  k.mesh(k.geo(new THREE.BoxGeometry(0.09, 0.006, 0.008)), dark, arm, [0.045, 0, 0]);
  k.mesh(k.geo(new THREE.BoxGeometry(0.008, 0.016, 0.04)), brass, arm, [0.09, 0, 0]);
  const ARM_REST = 1.5;

  const MOUTH = new THREE.Vector3(-0.1, CARD_T / 2 + 0.0005, -0.005);
  const FINAL = new THREE.Vector3(0.045, CARD_T / 2 + 0.0005, 0.08);

  // Tool: a violet lamp over three card backs.
  const tool = k.group(root);
  tool.name = 'tool';
  const LX = 0.04;
  const LZ = 0.07;
  k.mesh(k.geo(new THREE.CylinderGeometry(0.03, 0.035, 0.012, 12)), dark, tool, [0.19, 0.006, -0.04]);
  k.mesh(k.geo(new THREE.CylinderGeometry(0.005, 0.005, 0.26, 6)), brass, tool, [0.19, 0.13, -0.04]);
  const lampArm = k.rod(0.004, brass, tool);
  rodBetween(lampArm, { x: 0.19, y: 0.255, z: -0.04 }, { x: LX + 0.02, y: 0.255, z: LZ - 0.04 });
  const head = k.group(tool, [LX + 0.02, 0.23, LZ - 0.04]);
  head.rotation.set(0.35, 0, -0.15);
  k.mesh(k.geo(new THREE.CylinderGeometry(0.018, 0.04, 0.05, 12, 1, true)), k.std(C.iron, { rough: 0.6, side: THREE.DoubleSide }), head);
  const bulbMat = k.std(0x2a1a40, { emissive: C.violet, emissiveIntensity: 0 });
  k.mesh(k.geo(new THREE.SphereGeometry(0.016, 10, 6)), bulbMat, head, [0, -0.01, 0]);
  const beamMat = k.basic(C.violet, { transparent: true, opacity: 0, additive: true });
  k.mesh(k.geo(new THREE.CylinderGeometry(0.035, 0.12, 0.22, 16, 1, true)), beamMat, tool, [LX + 0.01, 0.12, LZ - 0.015], [0.2, 0, -0.08]);
  const pool = k.mesh(k.geo(new THREE.CircleGeometry(0.12, 20)), k.basic(C.violet, { transparent: true, opacity: 0, additive: true }), tool, [LX, 0.0012, LZ], [-Math.PI / 2, 0, 0]);
  const toolBack = k.std(0xffffff, { map: backTex, rough: 0.8, emissive: C.violet, emissiveIntensity: 0 });
  const inkTex = k.canvas(64, 90, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#ffffff';
    // The cheat's marks: a dot code in two corners and a slash across the middle.
    for (const [x, y] of [[12, 12], [20, 12], [12, 20], [w - 12, h - 12], [w - 20, h - 12], [w - 12, h - 20]] as const) {
      g.beginPath();
      g.arc(x, y, 3.5, 0, TAU);
      g.fill();
    }
    g.strokeStyle = '#ffffff';
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(16, h / 2 + 14);
    g.lineTo(w - 16, h / 2 - 14);
    g.stroke();
  });
  const inkMat = k.basic(0xe8dcff, { map: inkTex, transparent: true, opacity: 0, additive: true });
  const inkGeo = k.geo(new THREE.PlaneGeometry(CARD_W, CARD_L));
  for (let i = 0; i < 3; i++) {
    const g = k.group(tool, [LX + (i - 1) * 0.05, CARD_T / 2 + 0.0005 + i * 0.0018, LZ - 0.005 + Math.abs(i - 1) * 0.012]);
    g.rotation.y = (1 - i) * 0.22;
    k.mesh(cardGeo, [edge, edge, back, toolBack, edge, edge], g, [0, 0, 0], [0, 0, Math.PI]);
    k.mesh(inkGeo, inkMat, g, [0, CARD_T / 2 + 0.0004, 0], [-Math.PI / 2, 0, 0]);
  }

  let toolOn = false;
  function hideTool(): void {
    toolOn = false;
    tool.visible = false;
    card.visible = true;
  }
  hideTool();

  function showCard(index: number): void {
    cardMats[2] = faceMat(index);
    card.material = cardMats;
  }

  const parts: Parts = {
    root,
    round(t, cosmetic, hit) {
      hideTool();
      // The hit decides; cosmetic picks which card. A mismatch cannot show: rank is forced into range.
      const suit = Math.floor(cosmetic / 13) % 4;
      let rank = cosmetic % 13;
      if (hit && rank < 9) rank = 9;
      if (!hit && rank >= 9) rank = 8;
      showCard(suit * 13 + rank);
      const yaw = (hash01(cosmetic * 7 + 3) - 0.5) * 0.24;
      const push = smooth(seg(t, 0.08, 0.38));
      const flip = smooth(seg(t, 0.38, 0.58));
      arm.rotation.y = ARM_REST - 1.9 * push * (1 - smooth(seg(t, 0.45, 0.7)));
      card.position.lerpVectors(MOUTH, FINAL, 0.85 * push + 0.15 * flip);
      card.position.y += 0.045 * Math.sin(flip * Math.PI) + bounce(seg(t, 0.58, 0.66), 2, 0.004);
      card.rotation.set(0, lerp(0.45, yaw, push), Math.PI * (1 - flip));
      if (t < 0.08) card.position.x -= 0.02 * (1 - t / 0.08);
    },
    rest(last) {
      arm.rotation.y = ARM_REST;
      if (!last) {
        showCard(0);
        card.position.copy(MOUTH);
        card.position.x -= 0.02;
        card.rotation.set(0, 0.45, Math.PI);
      } else {
        const suit = Math.floor(last.cosmetic / 13) % 4;
        let rank = last.cosmetic % 13;
        if (last.hit && rank < 9) rank = 9;
        if (!last.hit && rank >= 9) rank = 8;
        showCard(suit * 13 + rank);
        card.position.copy(FINAL);
        card.rotation.set(0, (hash01(last.cosmetic * 7 + 3) - 0.5) * 0.24, 0);
      }
      card.visible = !toolOn;
    },
    tool(t, positive) {
      if (t === null) {
        hideTool();
        return;
      }
      toolOn = true;
      tool.visible = true;
      card.visible = false;
      tool.position.x = 0.4 * (1 - toolArrive(t));
      // Switch on with a short stutter, then steady.
      const on = t < 0.22 ? 0 : t < 0.3 ? (Math.floor(t * 60) % 2 === 0 ? 1 : 0.2) : 1;
      bulbMat.emissiveIntensity = 2.5 * on;
      beamMat.opacity = 0.1 * on;
      (pool.material as THREE.MeshBasicMaterial).opacity = 0.22 * on;
      toolBack.emissiveIntensity = 0.35 * on;
      inkMat.opacity = positive ? on * smooth(seg(t, 0.4, 0.6)) : 0;
    },
  };
  parts.rest(null);
  return parts;
}

/* ======================================================================================
   WHEEL. Hit = the ball lands in one of the House's 3 pockets (0, 1, 2) of 12. `cosmetic` is
   the pocket. The House's sector is tallow with a skull band; the rest alternate black and
   green. The rotor spins down and stops with the ball's pocket facing the player.
   Tool: the spirit level, laid across the rim; a tilted table puts the bubble off centre.
   ====================================================================================== */
const POCKETS = 12;
const ROTOR_R = 0.135;
const POCKET_R = 0.103;
const TRACK_R = 0.153;

function drawRotor(g: CanvasRenderingContext2D, w: number): void {
  const c = w / 2;
  const R = w / 2;
  g.fillStyle = CSS.wood;
  g.fillRect(0, 0, w, w);
  const step = TAU / POCKETS;
  // Canvas x is the rotor's x, canvas y its z (toward the player); angle phi from +z toward +x.
  const at = (r: number, phi: number): [number, number] => [c + r * Math.sin(phi), c + r * Math.cos(phi)];
  for (let i = 0; i < POCKETS; i++) {
    const house = i < 3;
    g.fillStyle = house ? CSS.tallow : i % 2 === 0 ? CSS.black : '#1c3a24';
    g.beginPath();
    for (let j = 0; j <= 8; j++) {
      const [x, y] = at(R * 0.99, i * step + (j / 8) * step);
      if (j === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    for (let j = 8; j >= 0; j--) {
      const [x, y] = at(R * 0.6, i * step + (j / 8) * step);
      g.lineTo(x, y);
    }
    g.closePath();
    g.fill();
    // Numerals read upright for the player when the pocket faces them.
    const phi = (i + 0.5) * step;
    const [x, y] = at(R * 0.8, phi);
    g.save();
    g.translate(x, y);
    g.rotate(-phi);
    g.fillStyle = house ? CSS.black : CSS.bone;
    g.font = 'bold 24px Georgia, serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(String(i + 1), 0, 0);
    g.restore();
  }
  // The House's band: a brass arc inside its three pockets, with a skull at its middle.
  g.strokeStyle = CSS.tallow;
  g.lineWidth = R * 0.16;
  g.beginPath();
  for (let j = 0; j <= 24; j++) {
    const [x, y] = at(R * 0.5, (j / 24) * 3 * step);
    if (j === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.stroke();
  const [sx, sy] = at(R * 0.5, 1.5 * step);
  g.save();
  g.translate(sx, sy);
  g.rotate(-1.5 * step);
  drawSkull(g, 0, 0, R * 0.2, CSS.black, CSS.tallow);
  g.restore();
  g.fillStyle = '#2a1a10';
  g.beginPath();
  g.arc(c, c, R * 0.3, 0, TAU);
  g.fill();
}

function buildWheel(k: Kit): Parts {
  const root = new THREE.Group();
  const brass = k.brass();
  const dark = k.brass(true);
  const wood = k.std(C.wood, { rough: 0.8 });
  const CZ = -0.01;
  const bowl = k.group(root, [0, 0, CZ]);
  const profile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.185, 0.0),
    new THREE.Vector2(0.19, 0.05),
    new THREE.Vector2(0.183, 0.066),
    new THREE.Vector2(0.172, 0.066),
    new THREE.Vector2(0.162, 0.056),
    new THREE.Vector2(0.14, 0.046),
    new THREE.Vector2(0.0, 0.046),
  ];
  k.mesh(k.geo(new THREE.LatheGeometry(profile, 24)), wood, bowl);
  k.mesh(k.geo(new THREE.TorusGeometry(0.183, 0.004, 4, 24)), brass, bowl, [0, 0.066, 0], [Math.PI / 2, 0, 0]);
  const rotor = k.group(bowl, [0, 0.046, 0]);
  const topTex = k.canvas(256, 256, (g, w) => drawRotor(g, w));
  k.mesh(k.geo(new THREE.CircleGeometry(ROTOR_R, 36)), k.std(0xffffff, { map: topTex, rough: 0.7 }), rotor, [0, 0.003, 0], [-Math.PI / 2, 0, 0]);
  k.mesh(k.geo(new THREE.CylinderGeometry(ROTOR_R, ROTOR_R, 0.006, 24, 1, true)), dark, rotor);
  const fretGeo = k.geo(new THREE.BoxGeometry(0.0025, 0.008, ROTOR_R * 0.38));
  for (let i = 0; i < POCKETS; i++) {
    const phi = (i * TAU) / POCKETS;
    const f = k.mesh(fretGeo, brass, rotor, [Math.sin(phi) * ROTOR_R * 0.79, 0.006, Math.cos(phi) * ROTOR_R * 0.79]);
    f.rotation.y = phi;
  }
  k.mesh(k.geo(new THREE.CylinderGeometry(0.014, 0.03, 0.035, 10)), brass, rotor, [0, 0.02, 0]);
  const cross = k.group(rotor, [0, 0.04, 0]);
  k.mesh(k.geo(new THREE.BoxGeometry(0.07, 0.005, 0.005)), dark, cross);
  k.mesh(k.geo(new THREE.BoxGeometry(0.005, 0.005, 0.07)), dark, cross);
  k.mesh(k.geo(new THREE.SphereGeometry(0.008, 8, 6)), brass, cross, [0, 0.004, 0]);
  const ball = k.mesh(k.geo(new THREE.SphereGeometry(0.0095, 10, 8)), k.std(C.bone, { rough: 0.35 }), bowl);

  const PHI_FINAL = -0.2;
  const step = TAU / POCKETS;
  const POCKET_Y = 0.046 + 0.0095 + 0.002;
  function rotorFinal(pocket: number): number {
    return PHI_FINAL - (pocket + 0.5) * step;
  }
  function ballAt(r: number, phi: number, y: number): void {
    ball.position.set(Math.sin(phi) * r, y, Math.cos(phi) * r);
  }

  // Tool: a brass spirit level across the front of the rim.
  const tool = k.group(root, [0, 0, 0]);
  tool.name = 'tool';
  const LZ = CZ + 0.07;
  const LY = 0.074;
  k.mesh(k.geo(new THREE.BoxGeometry(0.4, 0.016, 0.03)), dark, tool, [0, LY, LZ]);
  for (const sx of [-1, 1]) k.mesh(k.geo(new THREE.BoxGeometry(0.012, 0.02, 0.03)), brass, tool, [sx * 0.085, LY + 0.017, LZ]);
  k.mesh(k.geo(new THREE.CylinderGeometry(0.015, 0.015, 0.17, 12, 1, true)), k.std(0x8a9a50, { transparent: true, opacity: 0.55, emissive: 0x2a3010, rough: 0.2, side: THREE.DoubleSide }), tool, [0, LY + 0.024, LZ], [0, 0, Math.PI / 2]);
  for (const sx of [-1, 1]) {
    k.mesh(k.geo(new THREE.TorusGeometry(0.0155, 0.0022, 4, 12)), k.std(C.black), tool, [sx * 0.02, LY + 0.024, LZ], [0, Math.PI / 2, 0]);
  }
  const bubble = k.mesh(k.geo(new THREE.SphereGeometry(0.012, 10, 6)), k.std(C.bone, { emissive: 0x8a8068, rough: 0.2 }), tool);
  bubble.scale.set(1.5, 0.55, 0.75);

  function hideTool(): void {
    tool.visible = false;
  }
  hideTool();

  const parts: Parts = {
    root,
    round(t, cosmetic, hit) {
      hideTool();
      let pocket = Math.floor(cosmetic) % POCKETS;
      if (hit && pocket > 2) pocket = 0;
      if (!hit && pocket < 3) pocket = 3;
      const s = seg(t, 0, 0.64);
      const theta = rotorFinal(pocket) + TAU * 1.4 * (1 - s) * (1 - s);
      rotor.rotation.y = theta;
      const u = seg(t, 0, 0.5);
      const rel = -TAU * 2.6 * (1 - u) * (1 - u);
      const drop = smooth(seg(t, 0.34, 0.5));
      const r = lerp(TRACK_R, POCKET_R, drop);
      const yTrack = 0.056 + 0.0095;
      const y = lerp(yTrack, POCKET_Y, drop) + bounce(seg(t, 0.42, 0.6), 3, 0.012);
      ballAt(r, (pocket + 0.5) * step + theta + rel, y);
    },
    rest(last) {
      if (!last) {
        rotor.rotation.y = 0.3;
        ballAt(TRACK_R, Math.PI * 0.85, 0.056 + 0.0095);
        return;
      }
      let pocket = Math.floor(last.cosmetic) % POCKETS;
      if (last.hit && pocket > 2) pocket = 0;
      if (!last.hit && pocket < 3) pocket = 3;
      rotor.rotation.y = rotorFinal(pocket);
      ballAt(POCKET_R, PHI_FINAL, POCKET_Y);
    },
    tool(t, positive) {
      if (t === null) {
        hideTool();
        return;
      }
      tool.visible = true;
      tool.position.x = 0.45 * (1 - toolArrive(t));
      const target = positive ? 0.06 : 0;
      const u = seg(t, 0.2, 0.6);
      const settle = 1 - seg(t, 0.5, 0.6);
      const x = target + (-0.055 - target) * Math.exp(-2.5 * u) * Math.cos(u * 8) * settle;
      bubble.position.set(x, LY + 0.031, LZ);
    },
  };
  parts.rest(null);
  return parts;
}

/* ======================================================================================
   RAFFLE DRUM. Hit = your colour is drawn (balls 0..4 of 20 are yours). Yours are tallow with
   a black band; the others plain bone. A wooden drum turns on its crank and drops one ball
   down a brass chute into a dish in front of the player.
   Tool: peek in the drum. The hatch opens; a short drum shows few of your balls inside.
   ====================================================================================== */
const BALL_R = 0.016;

function buildDrum(k: Kit): Parts {
  const root = new THREE.Group();
  const brass = k.brass();
  const dark = k.brass(true);
  const wood = k.std(C.woodLight, { rough: 0.85, flat: true });
  const woodDark = k.std(C.wood, { rough: 0.85 });
  const DY = 0.16;
  const DZ = -0.05;
  const R = 0.088;
  const L = 0.17;
  const APO = R * Math.cos(Math.PI / 6);

  // Stand: two wooden uprights carrying the axle.
  for (const sx of [-1, 1]) {
    k.mesh(k.geo(new THREE.BoxGeometry(0.018, DY + 0.01, 0.03)), woodDark, root, [sx * (L / 2 + 0.03), (DY + 0.01) / 2, DZ]);
    k.mesh(k.geo(new THREE.BoxGeometry(0.03, 0.012, 0.11)), woodDark, root, [sx * (L / 2 + 0.03), 0.006, DZ]);
  }
  for (const sx of [-1, 1]) {
    k.mesh(k.geo(new THREE.CylinderGeometry(0.006, 0.006, 0.05, 8)), dark, root, [sx * (L / 2 + 0.02), DY, DZ], [0, 0, Math.PI / 2]);
  }

  const drum = k.group(root, [0, DY, DZ]);
  const shell = k.group(drum);
  shell.rotation.z = Math.PI / 2;
  // Five fixed panels and the hatch panel (centred at 30 degrees, facing up toward the player).
  const panelGeo = k.geo(new THREE.BoxGeometry(L, 0.008, R));
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 6) * (1 + 2 * i);
    if (i === 0) continue;
    const p = k.mesh(panelGeo, wood, drum, [0, APO * Math.sin(a), APO * Math.cos(a)]);
    p.rotation.x = Math.PI / 2 - a;
  }
  for (const sx of [-1, 1]) {
    k.mesh(k.geo(new THREE.CylinderGeometry(R * 1.08, R * 1.08, 0.01, 6)), dark, drum, [sx * (L / 2 + 0.005), 0, 0], [0, 0, Math.PI / 2]);
    k.mesh(k.geo(new THREE.TorusGeometry(R * 0.85, 0.004, 4, 6)), brass, drum, [sx * (L / 2 + 0.002), 0, 0], [0, Math.PI / 2, 0]);
  }
  for (const hx of [-0.072, 0.072]) {
    k.mesh(k.geo(new THREE.TorusGeometry(R + 0.003, 0.004, 4, 6)), brass, drum, [hx, 0, 0], [0, Math.PI / 2, 0]);
  }
  // The hatch: hinged on the panel's upper edge (the vertex at 60 degrees).
  const HINGE_A = Math.PI / 3;
  const hinge = k.group(drum, [0, R * Math.sin(HINGE_A), R * Math.cos(HINGE_A)]);
  const door = k.group(hinge);
  const doorA = Math.PI / 6;
  const doorMesh = k.mesh(panelGeo, wood, door, [0, APO * Math.sin(doorA) - R * Math.sin(HINGE_A), APO * Math.cos(doorA) - R * Math.cos(HINGE_A)]);
  doorMesh.rotation.x = Math.PI / 2 - doorA;
  k.mesh(k.geo(new THREE.BoxGeometry(0.03, 0.012, 0.012)), brass, door, [0, doorMesh.position.y + 0.006 * Math.sin(doorA), doorMesh.position.z + 0.006 * Math.cos(doorA)]);
  // Crank on the right end, turning with the drum.
  k.mesh(k.geo(new THREE.BoxGeometry(0.008, 0.07, 0.012)), brass, drum, [L / 2 + 0.045, -0.03, 0]);
  k.mesh(k.geo(new THREE.CylinderGeometry(0.007, 0.007, 0.03, 8)), k.std(C.bone, { rough: 0.5 }), drum, [L / 2 + 0.06, -0.062, 0], [0, 0, Math.PI / 2]);

  // Chute and dish.
  const CHUTE_A = new THREE.Vector3(0, DY - R - 0.002, DZ + 0.03);
  const DISH = new THREE.Vector3(0, 0, 0.1);
  const CHUTE_B = new THREE.Vector3(0, 0.03 + BALL_R, DISH.z - 0.035);
  const chute = k.rod(0.012, k.std(C.brass, { rough: 0.5, metal: 0.3, flat: true }), root, 5);
  rodBetween(chute, CHUTE_A, { x: 0, y: 0.03, z: DISH.z - 0.035 });
  k.mesh(k.geo(new THREE.CylinderGeometry(0.04, 0.028, 0.016, 14)), brass, root, [DISH.x, 0.008, DISH.z]);
  k.mesh(k.geo(new THREE.CylinderGeometry(0.032, 0.032, 0.002, 14)), k.std(C.black), root, [DISH.x, 0.0165, DISH.z]);

  const bandTex = k.canvas(64, 32, (g, w, h) => {
    g.fillStyle = CSS.black;
    g.fillRect(0, 0, w, h);
    g.fillStyle = CSS.tallow;
    g.fillRect(0, h * 0.3, w, h * 0.12);
    g.fillRect(0, h * 0.58, w, h * 0.12);
  });
  const ballGeo = k.geo(new THREE.SphereGeometry(BALL_R, 10, 7));
  const ballGeoLow = k.geo(new THREE.SphereGeometry(BALL_R, 8, 6));
  const yours = k.std(0xffffff, { map: bandTex, rough: 0.45 });
  const theirs = k.std(C.bone, { rough: 0.45 });
  const ball = k.mesh(ballGeo, theirs, root);

  // Inside the drum (seen only through the open hatch): fifteen balls heaped against the back
  // panel, which faces the hatch, so the player can count them.
  const inside = k.group(drum);
  const insideBalls: THREE.Mesh[] = [];
  const v240 = new THREE.Vector2(R * Math.sin((4 * Math.PI) / 3), R * Math.cos((4 * Math.PI) / 3));
  const v180 = new THREE.Vector2(0, -R);
  for (let row = 0; row < 3; row++) {
    const sAlong = 0.22 + row * 0.3;
    const y = lerp(v240.x, v180.x, sAlong) + 0.5 * (BALL_R + 0.005);
    const z = lerp(v240.y, v180.y, sAlong) + 0.866 * (BALL_R + 0.005);
    for (let i = 0; i < 5; i++) {
      insideBalls.push(k.mesh(ballGeoLow, theirs, inside, [(i - 2) * 0.034 + (row % 2) * 0.01 - 0.005, y, z]));
    }
  }

  function hideTool(): void {
    hinge.rotation.x = 0;
    inside.visible = false;
  }
  hideTool();

  function placeDrawn(isYours: boolean, cosmetic: number): void {
    ball.material = isYours ? yours : theirs;
    ball.rotation.set(1.0, hash01(cosmetic * 13 + 1) * TAU, 0);
  }

  const parts: Parts = {
    root,
    round(t, cosmetic, hit, variant = 0) {
      hideTool();
      // two or three whole turns (the hatch ends where it started), by the round index
      drum.rotation.x = -TAU * (2 + Math.floor(hash01(variant * 19 + 4) * 2)) * smooth(seg(t, 0, 0.46));
      placeDrawn(hit, cosmetic);
      ball.visible = t >= 0.44;
      const roll = seg(t, 0.44, 0.58);
      const settle = seg(t, 0.58, 0.68);
      if (roll < 1) {
        ball.position.lerpVectors(CHUTE_A, CHUTE_B, easeIn(roll));
        ball.rotation.x = 1.0 + roll * 12;
      } else {
        ball.position.set(DISH.x, 0.017 + BALL_R + bounce(settle, 2, 0.012), lerp(DISH.z - 0.03, DISH.z, easeOut(settle)));
      }
    },
    rest(last) {
      drum.rotation.x = 0;
      if (!last) {
        ball.visible = false;
      } else {
        ball.visible = true;
        placeDrawn(last.hit, last.cosmetic);
        ball.position.set(DISH.x, 0.017 + BALL_R, DISH.z);
      }
    },
    tool(t, positive) {
      if (t === null) {
        hideTool();
        return;
      }
      drum.rotation.x = 0;
      inside.visible = true;
      // The hatch swings up and back on its hinge.
      hinge.rotation.x = -2.0 * smooth(seg(t, 0.25, 0.55));
      const mine = positive ? [7] : [1, 6, 8, 13];
      insideBalls.forEach((b, i) => {
        b.material = mine.includes(i) ? yours : theirs;
        b.rotation.set(1.0, i * 1.3, 0);
      });
    },
  };
  parts.rest(null);
  return parts;
}

/* ======================================================================================
   SLOTS. Hit = three of a kind. cosmetic = r0*36 + r1*6 + r2, each reel 0..5. Symbols: skull,
   bell, seven, bar, star, moon, in black, brass and oxblood on bone. The lever pulls itself;
   the reels stop left to right.
   Tool: open the back. The machine turns round and its back door opens; a rigged machine shows
   a black brake shoe on the third reel and a bent pawl.
   ====================================================================================== */
const SYMBOLS = 6;
const REEL_R = 0.05;
const REEL_W = 0.042;

function drawSymbol(g: CanvasRenderingContext2D, sym: number, s: number): void {
  // Drawn around (0, 0), about s across, upright.
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  switch (sym) {
    case 0:
      drawSkull(g, 0, 0, s * 0.95, CSS.black, CSS.bone);
      break;
    case 1: // bell
      g.fillStyle = CSS.brassDark;
      g.beginPath();
      g.moveTo(-0.38 * s, 0.25 * s);
      g.quadraticCurveTo(-0.3 * s, -0.42 * s, 0, -0.42 * s);
      g.quadraticCurveTo(0.3 * s, -0.42 * s, 0.38 * s, 0.25 * s);
      g.closePath();
      g.fill();
      g.fillRect(-0.44 * s, 0.22 * s, 0.88 * s, 0.1 * s);
      g.beginPath();
      g.arc(0, 0.38 * s, 0.09 * s, 0, TAU);
      g.fill();
      break;
    case 2:
      g.fillStyle = CSS.oxblood;
      g.font = `bold ${Math.round(s * 1.05)}px Georgia, serif`;
      g.fillText('7', 0, 0.05 * s);
      break;
    case 3:
      g.fillStyle = CSS.black;
      g.fillRect(-0.46 * s, -0.22 * s, 0.92 * s, 0.44 * s);
      g.fillStyle = CSS.bone;
      g.font = `bold ${Math.round(s * 0.34)}px Georgia, serif`;
      g.fillText('BAR', 0, 0.02 * s);
      break;
    case 4: {
      g.fillStyle = CSS.brassDark;
      g.beginPath();
      for (let i = 0; i < 10; i++) {
        const r = (i % 2 === 0 ? 0.48 : 0.2) * s;
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        if (i === 0) g.moveTo(r * Math.cos(a), r * Math.sin(a));
        else g.lineTo(r * Math.cos(a), r * Math.sin(a));
      }
      g.closePath();
      g.fill();
      break;
    }
    default: // moon
      g.fillStyle = CSS.black;
      g.beginPath();
      g.arc(0, 0, 0.42 * s, 0, TAU);
      g.fill();
      g.fillStyle = CSS.bone;
      g.beginPath();
      g.arc(0.18 * s, -0.08 * s, 0.36 * s, 0, TAU);
      g.fill();
  }
}

function buildSlots(k: Kit): Parts {
  const root = new THREE.Group();
  const brass = k.brass();
  const dark = k.brass(true);
  const wood = k.std(C.wood, { rough: 0.8 });
  const woodLight = k.std(C.woodLight, { rough: 0.8 });
  const machine = k.group(root, [0, 0, -0.05]);
  machine.scale.setScalar(1.12);
  // Cabinet, in the machine's frame: front at z = +0.065, back at -0.065.
  const W = 0.2;
  const D = 0.13;
  const WIN_Y0 = 0.108;
  const WIN_Y1 = 0.176;
  const TOP = 0.25;
  k.mesh(k.geo(new THREE.BoxGeometry(W + 0.03, 0.03, D + 0.03)), wood, machine, [0, 0.015, 0]);
  for (const sx of [-1, 1]) k.mesh(k.geo(new THREE.BoxGeometry(0.02, TOP - 0.03, D)), woodLight, machine, [sx * (W / 2 - 0.01), 0.03 + (TOP - 0.03) / 2, 0]);
  k.mesh(k.geo(new THREE.BoxGeometry(W, 0.02, D)), woodLight, machine, [0, TOP - 0.01, 0]);
  k.mesh(k.geo(new THREE.BoxGeometry(W - 0.04, WIN_Y0 - 0.03, 0.02)), woodLight, machine, [0, (0.03 + WIN_Y0) / 2, D / 2 - 0.01]);
  k.mesh(k.geo(new THREE.BoxGeometry(W - 0.04, TOP - 0.02 - WIN_Y1, 0.02)), woodLight, machine, [0, (WIN_Y1 + TOP - 0.02) / 2, D / 2 - 0.01]);
  k.mesh(k.geo(new THREE.BoxGeometry(W - 0.04, 0.008, 0.03)), brass, machine, [0, WIN_Y0, D / 2 - 0.005]);
  k.mesh(k.geo(new THREE.BoxGeometry(W - 0.04, 0.008, 0.03)), brass, machine, [0, WIN_Y1, D / 2 - 0.005]);
  k.mesh(k.geo(new THREE.BoxGeometry(W - 0.04, 0.03, D - 0.02)), k.std(C.black), machine, [0, 0.045, 0]);
  // Crest: a half disc of brass with a bone plaque.
  k.mesh(k.geo(new THREE.CylinderGeometry(0.07, 0.07, 0.02, 16, 1, false, -Math.PI / 2, Math.PI)), dark, machine, [0, TOP, 0.02], [Math.PI / 2, 0, 0]);
  k.mesh(k.geo(new THREE.CircleGeometry(0.03, 12)), k.std(C.bone, { map: k.canvas(32, 32, (g) => { g.fillStyle = CSS.bone; g.fillRect(0, 0, 32, 32); drawSkull(g, 16, 16, 26, CSS.black, CSS.bone); }) }), machine, [0, TOP + 0.028, 0.031]);
  // Payline arrows at the window's sides.
  for (const sx of [-1, 1]) {
    const a = k.mesh(k.geo(new THREE.ConeGeometry(0.008, 0.016, 3)), brass, machine, [sx * (W / 2 - 0.026), (WIN_Y0 + WIN_Y1) / 2, D / 2 + 0.002]);
    a.rotation.z = sx * Math.PI / 2;
  }

  // Reels.
  const strip = k.canvas(64 * SYMBOLS, 64, (g) => {
    g.fillStyle = CSS.bone;
    g.fillRect(0, 0, 64 * SYMBOLS, 64);
    for (let i = 0; i < SYMBOLS; i++) {
      g.save();
      g.translate(i * 64 + 32, 32);
      g.rotate(Math.PI / 2);
      drawSymbol(g, i, 50);
      g.restore();
      g.fillStyle = '#9a8c6c';
      g.fillRect(i * 64, 0, 2, 64);
    }
  });
  const reelGeo = k.geo(new THREE.CylinderGeometry(REEL_R, REEL_R, REEL_W, 24, 1, true));
  // a small lamp behind the reel window: the faces glow faintly so they read in candlelight
  const reelMat = k.std(0xffffff, { map: strip, rough: 0.7, side: THREE.DoubleSide, emissive: 0xffffff, emissiveIntensity: 0.32 });
  reelMat.emissiveMap = strip;
  const capGeo = k.geo(new THREE.CylinderGeometry(REEL_R * 0.98, REEL_R * 0.98, 0.003, 6));
  const starGeo = k.geo(new THREE.CylinderGeometry(0.032, 0.032, 0.006, 6));
  const reels: THREE.Group[] = [];
  const REEL_Z = D / 2 - 0.022 - REEL_R;
  const REEL_Y = (WIN_Y0 + WIN_Y1) / 2;
  for (let i = 0; i < 3; i++) {
    const g = k.group(machine, [(i - 1) * (REEL_W + 0.006), REEL_Y, REEL_Z]);
    k.mesh(reelGeo, reelMat, g, [0, 0, 0], [0, 0, Math.PI / 2]);
    k.mesh(capGeo, wood, g, [REEL_W / 2, 0, 0], [0, 0, Math.PI / 2]);
    k.mesh(starGeo, brass, g, [-REEL_W / 2 + 0.004, 0, 0], [0, 0, Math.PI / 2]);
    reels.push(g);
  }
  // Lever on the right side.
  const lever = k.group(machine, [W / 2 + 0.012, 0.12, 0]);
  k.mesh(k.geo(new THREE.CylinderGeometry(0.012, 0.012, 0.016, 10)), dark, lever, [0, 0, 0], [0, 0, Math.PI / 2]);
  k.mesh(k.geo(new THREE.CylinderGeometry(0.004, 0.004, 0.12, 6)), brass, lever, [0.01, 0.06, 0]);
  k.mesh(k.geo(new THREE.SphereGeometry(0.013, 10, 8)), k.std(C.black, { rough: 0.35 }), lever, [0.01, 0.125, 0]);

  // The back: a door hinged on the machine's left side (seen on the right once it turns round).
  const hinge = k.group(machine, [-W / 2 + 0.01, 0.03, -D / 2 + 0.005]);
  k.mesh(k.geo(new THREE.BoxGeometry(W - 0.02, TOP - 0.05, 0.01)), wood, hinge, [(W - 0.02) / 2, (TOP - 0.05) / 2, 0]);
  k.mesh(k.geo(new THREE.BoxGeometry(0.01, 0.03, 0.012)), brass, hinge, [W - 0.04, (TOP - 0.05) / 2, -0.006]);
  // Behind the reels: a brass crossbar with one pawl per reel. A rigged machine shows a pawl
  // bent hard over and a black brake shoe clamped on the third reel.
  const back = k.group(machine);
  const BACK_Z = REEL_Z - REEL_R - 0.014;
  k.mesh(k.geo(new THREE.CylinderGeometry(0.004, 0.004, W - 0.04, 6)), dark, back, [0, REEL_Y + 0.06, BACK_Z], [0, 0, Math.PI / 2]);
  const pawlGeo = k.geo(new THREE.BoxGeometry(0.008, 0.034, 0.006));
  const pawls: THREE.Group[] = [];
  const pawlTips: THREE.Group[] = [];
  for (let i = 0; i < 3; i++) {
    const p = k.group(back, [(i - 1) * (REEL_W + 0.006), REEL_Y + 0.06, BACK_Z]);
    k.mesh(pawlGeo, brass, p, [0, -0.017, 0]);
    const tip = k.group(p, [0, -0.034, 0]);
    k.mesh(pawlGeo, brass, tip, [0, -0.017, 0]);
    pawls.push(p);
    pawlTips.push(tip);
  }
  const brake = k.group(back, [REEL_W + 0.006, REEL_Y - 0.004, BACK_Z]);
  k.mesh(k.geo(new THREE.BoxGeometry(0.05, 0.042, 0.02)), k.std(0x18181a, { rough: 0.5 }), brake);
  k.mesh(k.geo(new THREE.BoxGeometry(0.06, 0.008, 0.012)), brass, brake, [0, 0.012, -0.012]);
  k.mesh(k.geo(new THREE.BoxGeometry(0.06, 0.008, 0.012)), brass, brake, [0, -0.012, -0.012]);
  k.mesh(k.geo(new THREE.CylinderGeometry(0.007, 0.007, 0.012, 8)), k.std(C.bone, { rough: 0.4 }), brake, [0, 0, -0.016], [Math.PI / 2, 0, 0]);
  const brakeArm = k.rod(0.004, dark, back);
  rodBetween(brakeArm, { x: REEL_W + 0.006 + 0.03, y: REEL_Y - 0.004, z: BACK_Z - 0.01 }, { x: W / 2 - 0.02, y: REEL_Y + 0.03, z: BACK_Z - 0.01 });
  brake.add(brakeArm);
  brakeArm.position.sub(brake.position);
  back.visible = false;

  const STOPS = [0.38, 0.5, 0.62];
  function reelFinal(sym: number): number {
    return ((sym + 0.5) / SYMBOLS) * TAU;
  }
  function decode(cosmetic: number, hit: boolean): [number, number, number] {
    const a = Math.floor(cosmetic / 36) % 6;
    let b = Math.floor(cosmetic / 6) % 6;
    let c = cosmetic % 6;
    if (hit) b = c = a;
    else if (a === b && b === c) c = (c + 1) % 6;
    return [a, b, c];
  }

  function hideTool(): void {
    machine.rotation.y = 0;
    hinge.rotation.y = 0;
    back.visible = false;
  }
  hideTool();

  const parts: Parts = {
    root,
    round(t, cosmetic, hit) {
      hideTool();
      const syms = decode(cosmetic, hit);
      lever.rotation.x = 1.0 * smooth(seg(t, 0, 0.14)) * (1 - smooth(seg(t, 0.16, 0.34)));
      for (let i = 0; i < 3; i++) {
        const s = seg(t, 0.1, STOPS[i]!);
        const after = seg(t, STOPS[i]!, STOPS[i]! + 0.06);
        const knock = after > 0 && after < 1 ? 0.12 * Math.sin(after * Math.PI) : 0;
        reels[i]!.rotation.x = reelFinal(syms[i]!) - TAU * (2 + i) * (1 - s) * (1 - s) + knock;
      }
    },
    rest(last) {
      lever.rotation.x = 0;
      const syms = last ? decode(last.cosmetic, last.hit) : [0, 2, 4];
      for (let i = 0; i < 3; i++) reels[i]!.rotation.x = reelFinal(syms[i]!);
    },
    tool(t, positive) {
      if (t === null) {
        hideTool();
        return;
      }
      machine.rotation.y = Math.PI * smooth(seg(t, 0, 0.3));
      hinge.rotation.y = -1.9 * smooth(seg(t, 0.3, 0.55));
      back.visible = true;
      brake.visible = positive;
      pawls.forEach((p, i) => {
        // A clean pawl hangs straight onto its reel; the rigged one is bent hard over.
        const bent = positive && i === 1;
        p.rotation.set(0.2, 0, bent ? 0.35 : 0);
        pawlTips[i]!.rotation.set(bent ? -0.6 : 0, 0, bent ? 1.3 : 0);
      });
    },
  };
  parts.rest(null);
  return parts;
}

/* ======================================================================================
   SHELL GAME. Hit = the pea is under your shell. cosmetic = pick*3 + pea (slots 0..2, left to
   right as the player sees them). Three walnut shells hang on brass rods from a gantry and
   shuffle; a tallow token marks your shell; it lifts, then the shell with the pea lifts.
   Tool: the mirror. It shows the House's side of the board: a brass claw palming the pea.
   ====================================================================================== */
const SLOT_X: readonly number[] = [-0.1, 0, 0.1];
const SHELL_Z = 0.05;
const SWAPS = [[0, 1], [1, 2], [0, 2]] as const;
/** Every sequence of three swaps, grouped by the slot the pea (starting in the middle) ends in. */
const SHUFFLES: number[][][] = [[], [], []];
for (let i = 0; i < 27; i++) {
  const seq = [i % 3, Math.floor(i / 3) % 3, Math.floor(i / 9)];
  let pea = 1;
  for (const s of seq) {
    const [a, b] = SWAPS[s]!;
    if (pea === a) pea = b;
    else if (pea === b) pea = a;
  }
  SHUFFLES[pea]!.push(seq);
}

function drawMirrorScene(g: CanvasRenderingContext2D, w: number, h: number): void {
  // The House's side of the board, as the mirror shows it: shells seen from behind.
  g.fillStyle = '#14301e';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#2e1c10';
  g.fillRect(0, h * 0.62, w, h * 0.38);
  g.fillStyle = '#6a4a2c';
  for (let i = 0; i < 3; i++) {
    const cx = w * (0.22 + i * 0.28);
    g.beginPath();
    g.ellipse(cx, h * 0.64, w * 0.11, h * 0.2, 0, Math.PI, 0);
    g.closePath();
    g.fill();
  }
}

function buildShell(k: Kit): Parts {
  const root = new THREE.Group();
  const brass = k.brass();
  const dark = k.brass(true);
  k.mesh(k.geo(new THREE.BoxGeometry(0.38, 0.008, 0.17)), k.std(0x24160e, { rough: 0.85 }), root, [0, 0.004, 0.04]);
  const BOARD = 0.008;
  const prof: THREE.Vector2[] = [new THREE.Vector2(0.037, 0)];
  for (let i = 0; i <= 6; i++) {
    const a = (i / 6) * (Math.PI / 2);
    prof.push(new THREE.Vector2(0.035 * Math.cos(a) + 0.0001, 0.003 + 0.036 * Math.sin(a)));
  }
  const shellGeo = k.geo(new THREE.LatheGeometry(prof, 12));
  const shellMat = k.std(0x8c6a44, { rough: 0.8, flat: true, side: THREE.DoubleSide });
  const shells: THREE.Group[] = [];
  const rods: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const g = k.group(root);
    k.mesh(shellGeo, shellMat, g);
    k.mesh(k.geo(new THREE.CylinderGeometry(0.006, 0.008, 0.008, 8)), brass, g, [0, 0.041, 0]);
    shells.push(g);
    rods.push(k.rod(0.003, brass, root, 5));
  }
  // The works: a low box behind the board; each shell rides on a brass arm out of its slot.
  const WORKS = new THREE.Vector3(0, 0.03, -0.09);
  k.mesh(k.geo(new THREE.BoxGeometry(0.3, 0.06, 0.06)), k.std(C.wood, { rough: 0.85 }), root, [WORKS.x, 0.03, WORKS.z - 0.01]);
  k.mesh(k.geo(new THREE.BoxGeometry(0.26, 0.01, 0.004)), k.std(C.black), root, [WORKS.x, WORKS.y, WORKS.z + 0.021]);
  k.mesh(k.geo(new THREE.BoxGeometry(0.3, 0.006, 0.062)), dark, root, [WORKS.x, 0.062, WORKS.z - 0.01]);
  const pea = k.mesh(k.geo(new THREE.SphereGeometry(0.0115, 10, 8)), k.std(C.bone, { rough: 0.4, emissive: 0x201a10 }), root);
  const token = k.group(root);
  k.mesh(k.geo(new THREE.CylinderGeometry(0.016, 0.016, 0.006, 14)), k.std(C.tallow, { rough: 0.5 }), token, [0, 0.011, 0]);
  k.mesh(k.geo(new THREE.ConeGeometry(0.01, 0.018, 3)), k.std(C.black), token, [0, 0.016, -0.02], [-Math.PI / 2, 0, 0]);

  function placeShell(i: number, x: number, z: number, lift: number, tilt: number): void {
    const s = shells[i]!;
    s.position.set(x, BOARD + lift, z);
    s.rotation.set(-tilt, 0, 0);
    const backY = BOARD + lift + 0.03 * Math.cos(tilt);
    const backZ = z - 0.03 * Math.cos(tilt) - 0.03 * Math.sin(tilt);
    rodBetween(rods[i]!, { x, y: backY, z: backZ }, { x: x * 0.7, y: WORKS.y, z: WORKS.z + 0.02 });
  }

  /** Slot of each shell (by identity) after the first n swaps, and the pea's shell (always shell 1). */
  function slotsAfter(seq: number[], n: number): number[] {
    const slotOf = [0, 1, 2];
    for (let j = 0; j < n; j++) {
      const [a, b] = SWAPS[seq[j]!]!;
      for (let i = 0; i < 3; i++) {
        if (slotOf[i] === a) slotOf[i] = b;
        else if (slotOf[i] === b) slotOf[i] = a;
      }
    }
    return slotOf;
  }

  const SWAP_T = [0.16, 0.26, 0.36, 0.46];
  const PICK_LIFT = 0.05;

  // Tool: a mirror on a brass stand behind the board.
  const tool = k.group(root);
  tool.name = 'tool';
  const mirror = k.group(tool, [0.0, 0.17, -0.09]);
  mirror.rotation.x = -0.25;
  const sceneTex = k.canvas(128, 96, drawMirrorScene);
  const glass = k.mesh(k.geo(new THREE.CircleGeometry(0.085, 24)), k.std(0xffffff, { map: sceneTex, emissive: 0xffffff, rough: 0.2 }), mirror);
  glass.scale.set(1.25, 0.95, 1);
  const glassMat = glass.material as THREE.MeshStandardMaterial;
  glassMat.emissiveMap = sceneTex;
  glassMat.emissiveIntensity = 0.7;
  const frame = k.mesh(k.geo(new THREE.TorusGeometry(0.086, 0.006, 4, 24)), brass, mirror);
  frame.scale.set(1.25, 0.95, 1);
  k.mesh(k.geo(new THREE.CylinderGeometry(0.004, 0.004, 0.04, 6)), dark, tool, [0, 0.085, -0.09]);
  // In the mirror: the claw palming the pea (rigged), or the pea where it belongs (clean).
  const clawTex = k.canvas(96, 64, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = '#e0b860';
    g.lineCap = 'round';
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(w - 4, 8);
    g.lineTo(w * 0.62, h * 0.3);
    g.lineTo(w * 0.4, h * 0.46);
    g.stroke();
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(w * 0.4, h * 0.46);
    g.lineTo(w * 0.22, h * 0.36);
    g.moveTo(w * 0.4, h * 0.46);
    g.lineTo(w * 0.24, h * 0.7);
    g.stroke();
    g.fillStyle = CSS.bone;
    g.beginPath();
    g.arc(w * 0.22, h * 0.53, 11, 0, TAU);
    g.fill();
  });
  const claw = k.mesh(k.geo(new THREE.PlaneGeometry(0.11, 0.073)), k.std(0xffffff, { map: clawTex, transparent: true, emissive: 0xffffff, emissiveIntensity: 0.6, rough: 0.3 }), mirror, [0.02, 0.0, 0.003]);
  (claw.material as THREE.MeshStandardMaterial).emissiveMap = clawTex;
  const peekTex = k.canvas(32, 32, (g) => {
    g.clearRect(0, 0, 32, 32);
    g.fillStyle = CSS.bone;
    g.beginPath();
    g.arc(16, 18, 10, 0, TAU);
    g.fill();
  });
  const peek = k.mesh(k.geo(new THREE.PlaneGeometry(0.026, 0.026)), k.std(0xffffff, { map: peekTex, transparent: true, emissive: 0xffffff, emissiveIntensity: 0.6 }), mirror, [0.0, -0.022, 0.003]);
  (peek.material as THREE.MeshStandardMaterial).emissiveMap = peekTex;

  function hideTool(): void {
    tool.visible = false;
  }
  hideTool();

  function restPose(pick: number, peaSlot: number, shown: boolean): void {
    for (let i = 0; i < 3; i++) {
      const up = shown && (i === pick || i === peaSlot);
      placeShell(i, SLOT_X[i]!, SHELL_Z, up ? PICK_LIFT : 0, up ? 0.5 : 0);
    }
    pea.position.set(SLOT_X[peaSlot]!, BOARD + 0.0115, SHELL_Z);
    token.position.set(SLOT_X[pick]!, BOARD, SHELL_Z + 0.06);
  }

  const parts: Parts = {
    root,
    round(t, cosmetic, hit) {
      hideTool();
      const pick = Math.floor(cosmetic / 3) % 3;
      let peaSlot = cosmetic % 3;
      if (hit) peaSlot = pick;
      else if (peaSlot === pick) peaSlot = (pick + 1) % 3;
      const list = SHUFFLES[peaSlot]!;
      const seq = list[Math.floor(hash01(cosmetic * 101 + 7) * list.length)]!;
      // Which stage are we in? Each swap moves two shells along arcs, one in front, one behind.
      for (let shell = 0; shell < 3; shell++) {
        let x = SLOT_X[shell]!;
        let z = SHELL_Z;
        for (let j = 0; j < 3; j++) {
          const u = smooth(seg(t, SWAP_T[j]!, SWAP_T[j + 1]!));
          const from = slotsAfter(seq, j)[shell]!;
          const to = slotsAfter(seq, j + 1)[shell]!;
          if (t < SWAP_T[j]!) break;
          x = lerp(SLOT_X[from]!, SLOT_X[to]!, u);
          z = SHELL_Z + (from === to ? 0 : (to > from ? 0.045 : -0.045) * Math.sin(u * Math.PI));
        }
        // Show the pea at the start: the middle shell (shell 1) lifts and drops.
        const show = shell === 1 ? 0.04 * Math.sin(seg(t, 0, 0.14) * Math.PI) : 0;
        const finalSlot = slotsAfter(seq, 3)[shell]!;
        const isPick = finalSlot === pick;
        const isPea = shell === 1;
        let lift = show;
        let tilt = show > 0 ? 0.4 : 0;
        if (isPick) {
          const l = smooth(seg(t, 0.5, 0.58));
          lift += PICK_LIFT * l;
          tilt += 0.5 * l;
        } else if (isPea) {
          const l = smooth(seg(t, 0.58, 0.66));
          lift += PICK_LIFT * l;
          tilt += 0.5 * l;
        }
        placeShell(shell, x, z, lift, tilt);
        if (isPea) pea.position.set(x, BOARD + 0.0115, z);
      }
      const m = smooth(seg(t, 0.46, 0.52));
      token.position.set(lerp(0, SLOT_X[pick]!, m), BOARD, SHELL_Z + 0.06);
    },
    rest(last) {
      if (!last) {
        restPose(1, 1, false);
        return;
      }
      const pick = Math.floor(last.cosmetic / 3) % 3;
      let peaSlot = last.cosmetic % 3;
      if (last.hit) peaSlot = pick;
      else if (peaSlot === pick) peaSlot = (pick + 1) % 3;
      restPose(pick, peaSlot, true);
    },
    tool(t, positive) {
      if (t === null) {
        hideTool();
        return;
      }
      tool.visible = true;
      const rise = smooth(seg(t, 0, 0.2));
      tool.position.y = -0.2 * (1 - rise);
      tool.scale.setScalar(0.3 + 0.7 * rise);
      const look = smooth(seg(t, 0.4, 0.6));
      claw.visible = positive && t >= 0.4;
      claw.position.x = 0.0 + 0.03 * look;
      claw.position.y = 0.005 * look;
      peek.visible = !positive && t >= 0.4;
    },
  };
  parts.rest(null);
  return parts;
}

/* ---------- entry ---------- */
const BUILDERS: Record<DeviceId, (k: Kit) => Parts> = {
  coin: buildCoin,
  die: buildDie,
  cards: buildCards,
  wheel: buildWheel,
  drum: buildDrum,
  slots: buildSlots,
  shell: buildShell,
};

export function createDevice(id: DeviceId): DeviceModel {
  const k = new Kit();
  const p = BUILDERS[id](k);
  p.root.name = 'device:' + id;
  // Pickables: every mesh of the device itself; the tool prop is clicked through the UI instead.
  const pickables: THREE.Object3D[] = [];
  const walk = (o: THREE.Object3D): void => {
    if (o.name === 'tool') return;
    if ((o as THREE.Mesh).isMesh) pickables.push(o);
    for (const c of o.children) walk(c);
  };
  walk(p.root);
  return {
    id,
    root: p.root,
    pickables,
    round: p.round,
    rest: p.rest,
    tool: p.tool,
    dispose() {
      p.root.removeFromParent();
      k.dispose();
    },
  };
}
