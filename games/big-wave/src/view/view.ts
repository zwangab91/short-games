/* The 3D view: reads the rules' state and the sim's textures, decides nothing. */
import * as THREE from 'three';
import { createTerrain, createWaterSurface, setTerrainMarks, type WaterSim } from '@short/water';
import type { StageDef, StageKey } from '../rules/stages';
import type { Splash } from '../sim/setup';

export interface View {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  resize(w: number, h: number): void;
  /** Drop marker at a cell; `free` shows it as movable. */
  setMarker(x: number, y: number, visible: boolean, free: boolean): void;
  /** The stone: fraction 0 (just released) to 1 (touching the water), or null to hide it. */
  setStone(splash: Splash | null, fraction: number): void;
  setFlags(wet: boolean[]): void;
  setBest(runUp: number | null): void;
  /** The Mass level of the stone in play: sets how strongly waves are shaded. */
  setMass(level: number): void;
  /**
   * Called once per rule step (`dt` seconds of game time), with the seconds simulated since impact
   * while a run plays, or null between runs. On a stage whose look has a follow camera, the camera
   * glides to it as the wave travels and back for the next aim, at the same pace at any frame rate.
   * 'build' glides instead to the stage's build camera (where it has one), for drawing walls at the head.
   */
  follow(seconds: number | 'build' | null, dt: number): void;
  /** Put the camera back where the view keeps it, after a test moved it by hand. */
  resetCamera(): void;
  /** Cell under a pointer in -1..1 coordinates, on the still water plane; null off the pond. */
  pick(nx: number, ny: number): [number, number] | null;
  /** Cell under a pointer on the ground (the bed set by setGround, or the still water over it); null off the stage. */
  pickGround(nx: number, ny: number): [number, number] | null;
  /** The bed pickGround and the wall marks follow: the stage's bed with the walls standing. */
  setGround(bed: ArrayLike<number>): void;
  /**
   * The wall tool's marks: a ring at the cursor, and while a wall is being drawn, the part that will
   * be built (start to end) and, red, the part the budget does not reach (end to cursor). Null hides them.
   */
  setBuild(b: { cursor: [number, number]; start: [number, number] | null; end: [number, number] | null } | null): void;
  /** A stick's push turned into cells on the ground, relative to the camera: up moves away from it. */
  stickStep(ax: number, ay: number): [number, number];
  tick(seconds: number): void;
  /** Free the GPU resources of this view (not the sim's). */
  dispose(): void;
}

/* How each stage looks. Sizes scale with the stage (k = its width over the pond's), so a flag or
   the stone takes the same share of the screen at every scale; colours are mapped to each bed. */
interface Look {
  range: [number, number];
  depthScale: number;
  /**
   * Steepens the shading of waves (display only), per Mass level: a lake's first waves are low for
   * their depth and far from the camera, its last ones are tall; this keeps both readable.
   */
  normalScale: number[];
  /** Camera position and target as fractions of the stage's width and depth; heights in pond metres (times k). */
  eye: [number, number, number];
  target: [number, number, number];
  fog: [number, number];
  /** What stands at the finish: a post, a boathouse, or a stand of trees above the post. */
  finish: 'post' | 'boathouse' | 'trees';
  /** Size of flags and buoys against k (1 = the pond's share of the screen). */
  marks: number;
  /** Turn of the flags about the vertical, so their pennants face the camera. */
  flagTurn: number;
  /**
   * Cells to widen the best-run line beyond the scored shore, either side in y: the fjord scores a
   * narrow strip up its valley, and the line reads better drawn across the valley floor.
   */
  markWiden: number;
  /**
   * A second camera (metres, as fractions of width and depth like eye and target) that the view
   * glides to between `from` and `to` seconds after impact: the run-up, close.
   */
  follow?: { eye: [number, number, number]; target: [number, number, number]; from: number; to: number };
  /** A camera over the head of the stage, for drawing the funnel's walls (same units as eye and target). */
  build?: { eye: [number, number, number]; target: [number, number, number] };
}
const LOOKS: Record<StageKey, Look> = {
  pond: { range: [-0.55, 1.1], depthScale: 0.35, normalScale: [4], eye: [-0.41, 13, -0.4], target: [0.54, -1.3, 0.54], fog: [26, 60], finish: 'post', marks: 1, flagTurn: 0, markWiden: 0 },
  lake: { range: [-19, 32], depthScale: 9, normalScale: [40, 28, 20, 14, 10], eye: [-0.126, 7.67, 1.174], target: [0.692, -1, 0.398], fog: [30, 70], finish: 'boathouse', marks: 1, flagTurn: 0, markWiden: 0 },
  // the fjord is long: aim from behind the drop looking up its length, then follow the wave to the head
  fjord: {
    range: [-150, 300], depthScale: 120, normalScale: [30, 22, 15, 10, 7],
    eye: [-0.157, 5.3, 0.505], target: [0.706, -1.25, 0.505], fog: [40, 90], finish: 'trees', marks: 0.35, flagTurn: Math.PI / 2, markWiden: 12,
    follow: { eye: [0.569, 3.74, 0.505], target: [0.882, 0, 0.505], from: 25, to: 55 },
    build: { eye: [0.471, 8.73, 0.505], target: [0.824, 0, 0.505] },
  },
};
const POND_WIDTH = 15.9;

function stoneGeometry(): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, 1);
  const p = g.attributes.position as THREE.BufferAttribute;
  // squash and dent it a little so it reads as a stone, deterministically
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const k = 1 + 0.12 * Math.sin(x * 5.1 + y * 3.7) * Math.cos(z * 4.3);
    p.setXYZ(i, x * k * 1.1, y * k * 0.78, z * k);
  }
  g.computeVertexNormals();
  return g.toNonIndexed();
}

export function createView(sim: WaterSim, stage: StageDef, bed: ArrayLike<number>): View {
  const L = stage.cell;
  const look = LOOKS[stage.id];
  const k = ((stage.nx - 1) * L) / POND_WIDTH;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xd7e9ee);
  scene.fog = new THREE.Fog(0xd7e9ee, look.fog[0] * k, look.fog[1] * k);

  const terrain = createTerrain(sim, {
    palette: [0x4f6d63, 0x6f7f62, 0xd8c58f, 0xe4d3a0, 0x9cc06a, 0x77a552, 0x5f8f45],
    range: look.range,
    rock: 0x8f887a,
    wetDarkness: 0.6,
  });
  const water = createWaterSurface(sim, { color: 0x1f6f94, shallowColor: 0x6fd0c8, depthScale: look.depthScale, normalScale: look.normalScale[0] });
  scene.add(terrain, water);
  scene.add(new THREE.HemisphereLight(0xeaf4ff, 0x6b6450, 1.6));
  const sun = new THREE.DirectionalLight(0xfff1d6, 2.2);
  sun.position.set(-4 * k, 10 * k, -3 * k);
  scene.add(sun);

  const height = (x: number, y: number) => bed[Math.round(y) * stage.nx + Math.round(x)]!;

  // the drop marker: a ring on the water
  const marker = new THREE.Mesh(
    new THREE.RingGeometry(0.32, 0.42, 40),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide }),
  );
  marker.rotation.x = -Math.PI / 2;
  marker.scale.setScalar(k);
  marker.renderOrder = 2;
  scene.add(marker);

  // the wall tool: a ring at the cursor and two ribbons along the ground (built, and out of budget)
  let ground: ArrayLike<number> = bed;
  const groundAt = (x: number, y: number) => {
    const i = Math.min(stage.nx - 1, Math.max(0, Math.round(x)));
    const j = Math.min(stage.ny - 1, Math.max(0, Math.round(y)));
    return Math.max(ground[j * stage.nx + i]!, stage.level);
  };
  const cursorRing = new THREE.Mesh(
    new THREE.RingGeometry(0.75, 1.1, 32),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthTest: false, depthWrite: false, side: THREE.DoubleSide }),
  );
  cursorRing.rotation.x = -Math.PI / 2;
  cursorRing.scale.setScalar(L);
  cursorRing.renderOrder = 4;
  cursorRing.visible = false;
  scene.add(cursorRing);
  const ribbon = (color: number) => {
    const m = new THREE.Mesh(
      new THREE.BufferGeometry(),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, depthTest: false, depthWrite: false, side: THREE.DoubleSide }),
    );
    m.renderOrder = 3;
    m.visible = false;
    scene.add(m);
    return m;
  };
  const built = ribbon(0xffffff);
  const short = ribbon(0xd94a3a);
  /** A flat strip a wall's width (1.5 cells) from a to b, lying on the ground. */
  function lay(m: THREE.Mesh, a: [number, number], b: [number, number]): void {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 1e-6) {
      m.visible = false;
      return;
    }
    const n = Math.max(1, Math.ceil(len * 2));
    const px = (-(b[1] - a[1]) / len) * 0.75;
    const py = ((b[0] - a[0]) / len) * 0.75;
    const pos = new Float32Array((n + 1) * 6);
    const index: number[] = [];
    for (let i = 0; i <= n; i++) {
      const x = a[0] + ((b[0] - a[0]) * i) / n;
      const y = a[1] + ((b[1] - a[1]) * i) / n;
      const h = groundAt(x, y) + 0.3 * L;
      pos.set([(x - px) * L, h, (y - py) * L, (x + px) * L, h, (y + py) * L], i * 6);
      if (i < n) index.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2);
    }
    m.geometry.dispose();
    m.geometry = new THREE.BufferGeometry();
    m.geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    m.geometry.setIndex(index);
    m.visible = true;
  }
  let buildKey = '';

  const stone = new THREE.Mesh(stoneGeometry(), new THREE.MeshLambertMaterial({ color: 0x8a8378, flatShading: true }));
  stone.visible = false;
  scene.add(stone);

  // flags: a pole and a pennant; the last flag is the finish post
  const flagMeshes = stage.flags.map((f, idx) => {
    const last = idx === stage.flags.length - 1;
    const group = new THREE.Group();
    const h = height(f.x, f.y);
    group.position.set(f.x * L, h, f.y * L);
    group.scale.setScalar(k * look.marks * (last && look.finish === 'trees' ? 1.4 : 1));
    group.rotation.y = look.flagTurn;
    if (last && look.finish === 'boathouse') {
      // the boathouse: walls, a pitched roof, a door to the water; its sill is the finish line
      const wood = new THREE.MeshLambertMaterial({ color: 0x8b5e3c, flatShading: true });
      const walls = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.36, 0.4), wood);
      walls.position.y = 0.18;
      const roof = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.22, 4), new THREE.MeshLambertMaterial({ color: 0x5a6a73, flatShading: true }));
      roof.rotation.y = Math.PI / 4;
      roof.scale.set(1, 1, 0.82);
      roof.position.y = 0.36 + 0.11;
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.03, 0.42), new THREE.MeshLambertMaterial({ color: 0xd94a3a }));
      band.position.y = 0.015;
      group.add(walls, band, roof);
      group.rotation.y = Math.PI / 2;
    } else if (last && look.finish === 'post') {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 1.4, 8), new THREE.MeshLambertMaterial({ color: 0x7a5a3a, flatShading: true }));
      post.position.y = 0.7;
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.06, 8), new THREE.MeshLambertMaterial({ color: 0xd94a3a }));
      band.position.y = 0.03;
      group.add(post, band);
    } else {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.9, 6), new THREE.MeshLambertMaterial({ color: 0xf2f2f2 }));
      pole.position.y = 0.45;
      const shape = new THREE.BufferGeometry();
      shape.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0.9, 0, 0, 0.66, 0, 0.36, 0.78, 0]), 3));
      shape.computeVertexNormals();
      const pennant = new THREE.Mesh(shape, new THREE.MeshLambertMaterial({ color: 0xd94a3a, side: THREE.DoubleSide }));
      pennant.name = 'pennant';
      group.add(pole, pennant);
    }
    scene.add(group);
    return group;
  });

  // the tree line: conifers on the valley floor from the finish post up, about 30 m tall, placed by a
  // fixed hash so every load draws the same stand; none on the funnel's wall lines
  if (look.finish === 'trees') {
    const post = stage.flags[stage.flags.length - 1]!;
    const walls = new Set<number>();
    const f = stage.funnel;
    if (f) for (const side of [-1, 1]) walls.add(post.y + side * f.throat[1]);
    const spots: [number, number, number, number][] = [];
    for (let x = post.x; x <= stage.nx - 4; x += 1.5)
      for (let y = 2; y <= stage.ny - 3; y += 1.5) {
        const hx = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
        const jx = (hx - Math.floor(hx)) * 1.2 - 0.6;
        const hy = Math.sin(x * 39.346 + y * 11.135) * 24634.6345;
        const jy = (hy - Math.floor(hy)) * 1.2 - 0.6;
        const px = x + jx;
        const py = y + jy;
        if (px < post.x + 0.5 || px > stage.nx - 3) continue;
        const h = height(px, py);
        // on the valley floor only: not on the mountain walls (much higher than the floor here) and not in the water
        const floor = height(px, post.y);
        if (h <= stage.level + 2 || h > floor + 60) continue;
        if (f && px <= f.throat[2] + 1 && [...walls].some((wy) => Math.abs(py - wy) < 1.6)) continue;
        spots.push([px, py, h, 0.8 + 0.5 * (hx - Math.floor(hx))]);
      }
    const crown = new THREE.InstancedMesh(new THREE.ConeGeometry(9, 26, 6), new THREE.MeshLambertMaterial({ color: 0x2f5a3a, flatShading: true }), spots.length);
    const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(1.6, 2, 8, 5), new THREE.MeshLambertMaterial({ color: 0x5a4030 }), spots.length);
    const m = new THREE.Matrix4();
    spots.forEach(([px, py, h, sc], i) => {
      m.makeScale(sc, sc, sc).setPosition(px * L, h + (8 + 13) * sc, py * L);
      crown.setMatrixAt(i, m);
      m.makeScale(sc, sc, sc).setPosition(px * L, h + 4 * sc, py * L);
      trunk.setMatrixAt(i, m);
    });
    scene.add(crown, trunk);
  }

  // the buoy line: the edge of the aim zone, marked on the water every few cells
  const zone = stage.aimZone;
  if (zone) {
    const geo = new THREE.SphereGeometry(0.1, 12, 8);
    const mats = [new THREE.MeshLambertMaterial({ color: 0xd94a3a }), new THREE.MeshLambertMaterial({ color: 0xf2f2f2 })];
    let n = 0;
    for (let j = Math.max(zone.y0, 2); j <= Math.min(zone.y1, stage.ny - 3); j += 5) {
      const x = zone.x1 + 0.5;
      if (stage.level - height(x, j) <= 0) continue;
      const b = new THREE.Mesh(geo, mats[n++ % 2]);
      b.position.set(x * L, stage.level + 0.02 * k * look.marks, j * L);
      b.scale.setScalar(k * look.marks);
      scene.add(b);
    }
  }

  const camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.1 * k, 120 * k);
  const cx = (stage.nx - 1) * L;
  const cz = (stage.ny - 1) * L;
  // from behind the drop point: the drop near, the beach and the finish far, the whole stage in frame
  const at = (v: [number, number, number]) => new THREE.Vector3(v[0] * cx, v[1] * k, v[2] * cz);
  const aimEye = at(look.eye);
  const aimTarget = at(look.target);
  const follow = look.follow;
  const headEye = follow ? at(follow.eye) : aimEye;
  const headTarget = follow ? at(follow.target) : aimTarget;
  const buildEye = look.build ? at(look.build.eye) : aimEye;
  const buildTarget = look.build ? at(look.build.target) : aimTarget;
  camera.position.copy(aimEye);
  camera.lookAt(aimTarget);
  // blend: 0 = the aim camera, 1 = the follow camera; toBuild: 0 = that, 1 = the build camera.
  // `shown` is what the camera was last set to, so a camera moved by hand (the test hook) stays put
  // until a blend changes
  let blend = 0;
  let toBuild = 0;
  let shown = '0:0';
  const lookTarget = new THREE.Vector3();

  const raycaster = new THREE.Raycaster();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -stage.level);
  let clock = 0;
  let markerFree = false;

  return {
    scene,
    camera,
    resize(w, h) {
      camera.aspect = w / h;
      // keep the whole pond in frame on narrow screens
      camera.fov = w / h < 1.4 ? 52 : 40;
      camera.updateProjectionMatrix();
    },
    setMarker(x, y, visible, free) {
      marker.visible = visible;
      markerFree = free;
      marker.position.set(x * L, stage.level + 0.03 * k, y * L);
    },
    setStone(splash, fraction) {
      if (!splash) {
        stone.visible = false;
        return;
      }
      // the stone's own size, but never smaller on screen than a pond pebble
      const r = Math.max(Math.cbrt((3 * splash.volume) / (4 * Math.PI)), 0.3 * k);
      stone.visible = true;
      stone.scale.setScalar(r);
      const top = 7 * k;
      stone.position.set(splash.cx * L, stage.level + r * 0.6 + top * (1 - fraction * fraction), splash.cy * L);
      stone.rotation.set(fraction * 2.1, fraction * 1.3, 0.4);
    },
    setFlags(wet) {
      flagMeshes.forEach((g, i) => {
        const pennant = g.getObjectByName('pennant') as THREE.Mesh | undefined;
        if (pennant) (pennant.material as THREE.MeshLambertMaterial).color.set(wet[i] ? 0xf2c230 : 0xd94a3a);
        else {
          const band = g.children[1] as THREE.Mesh;
          (band.material as THREE.MeshLambertMaterial).color.set(wet[i] ? 0xf2c230 : 0xd94a3a);
        }
      });
    },
    resetCamera() {
      shown = '';
    },
    follow(seconds, dt) {
      if (look.build) toBuild = seconds === 'build' ? Math.min(1, toBuild + dt / 1.2) : Math.max(0, toBuild - dt / 1.2);
      if (!follow) return;
      let goal = 0;
      if (typeof seconds === 'number') {
        const u = Math.min(1, Math.max(0, (seconds - follow.from) / (follow.to - follow.from)));
        goal = u * u * (3 - 2 * u);
      }
      // toward the head as fast as the wave asks; back to the aim camera over about a second and a half
      blend = goal >= blend ? goal : Math.max(goal, blend - dt / 1.5);
    },
    setMass(level) {
      const n = look.normalScale;
      (water.material as THREE.ShaderMaterial).uniforms.normalScale!.value = n[Math.min(level, n.length - 1)]!;
    },
    setBest(runUp) {
      const t = stage.targetShore;
      const region = { x0: t.x0, x1: t.x1, y0: Math.max(0, t.y0 - look.markWiden), y1: Math.min(stage.ny - 1, t.y1 + look.markWiden) };
      setTerrainMarks(terrain, runUp === null ? [] : [{ height: stage.level + runUp, color: 0xffffff, region }]);
    },
    pick(nx, ny) {
      raycaster.setFromCamera(new THREE.Vector2(nx, ny), camera);
      const hit = raycaster.ray.intersectPlane(plane, new THREE.Vector3());
      if (!hit) return null;
      const x = hit.x / L;
      const y = hit.z / L;
      return x >= 0 && y >= 0 && x <= stage.nx - 1 && y <= stage.ny - 1 ? [x, y] : null;
    },
    pickGround(nx, ny) {
      raycaster.setFromCamera(new THREE.Vector2(nx, ny), camera);
      const { origin: o, direction: d } = raycaster.ray;
      // march along the ray in half cells until it passes under the ground, then halve back to it
      const step = 0.5 * L;
      const far = Math.hypot(stage.nx * L, stage.ny * L) + o.distanceTo(new THREE.Vector3((stage.nx * L) / 2, stage.level, (stage.ny * L) / 2));
      const inside = (x: number, y: number) => x >= 0 && y >= 0 && x <= stage.nx - 1 && y <= stage.ny - 1;
      const below = (t: number) => {
        const x = (o.x + d.x * t) / L;
        const y = (o.z + d.z * t) / L;
        return inside(x, y) && o.y + d.y * t <= groundAt(x, y);
      };
      for (let t = step; t <= far; t += step) {
        if (!below(t)) continue;
        let lo = t - step;
        let hi = t;
        for (let i = 0; i < 12; i++) {
          const mid = (lo + hi) / 2;
          if (below(mid)) hi = mid;
          else lo = mid;
        }
        return [(o.x + d.x * hi) / L, (o.z + d.z * hi) / L];
      }
      return null;
    },
    setGround(b) {
      ground = b;
      buildKey = '';
    },
    setBuild(b) {
      const key = b ? JSON.stringify(b) : '';
      if (key === buildKey) return;
      buildKey = key;
      cursorRing.visible = !!b;
      built.visible = false;
      short.visible = false;
      if (!b) return;
      cursorRing.position.set(b.cursor[0] * L, groundAt(b.cursor[0], b.cursor[1]) + 0.3 * L, b.cursor[1] * L);
      if (!b.start) return;
      if (b.end) lay(built, b.start, b.end);
      lay(short, b.end ?? b.start, b.cursor);
    },
    stickStep(ax, ay) {
      // the camera's forward and right, flattened onto the ground, in cells
      const f = new THREE.Vector3();
      camera.getWorldDirection(f);
      const len = Math.hypot(f.x, f.z) || 1;
      const fx = f.x / len;
      const fy = f.z / len;
      return [ax * -fy - ay * fx, ax * fx - ay * fy];
    },
    tick(seconds) {
      clock += seconds;
      const s = markerFree ? 1 + 0.08 * Math.sin(clock * 5) : 1;
      marker.scale.setScalar(s * k);
      if (`${blend}:${toBuild}` !== shown) {
        shown = `${blend}:${toBuild}`;
        const e = blend * blend * (3 - 2 * blend);
        const b = toBuild * toBuild * (3 - 2 * toBuild);
        camera.position.lerpVectors(aimEye, headEye, e).lerp(buildEye, b);
        lookTarget.lerpVectors(aimTarget, headTarget, e);
        camera.lookAt(lookTarget.lerp(buildTarget, b));
      }
    },
    dispose() {
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
        else mat?.dispose();
      });
    },
  };
}
