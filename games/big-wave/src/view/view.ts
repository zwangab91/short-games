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
  /** Cell under a pointer in -1..1 coordinates, on the still water plane; null off the pond. */
  pick(nx: number, ny: number): [number, number] | null;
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
}
const LOOKS: Record<StageKey, Look> = {
  pond: { range: [-0.55, 1.1], depthScale: 0.35, normalScale: [4], eye: [-0.41, 13, -0.4], target: [0.54, -1.3, 0.54], fog: [26, 60] },
  lake: { range: [-19, 32], depthScale: 9, normalScale: [40, 28, 20, 14, 10], eye: [-0.126, 7.67, 1.174], target: [0.692, -1, 0.398], fog: [30, 70] },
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

  const stone = new THREE.Mesh(stoneGeometry(), new THREE.MeshLambertMaterial({ color: 0x8a8378, flatShading: true }));
  stone.visible = false;
  scene.add(stone);

  // flags: a pole and a pennant; the last flag is the finish post
  const flagMeshes = stage.flags.map((f, idx) => {
    const last = idx === stage.flags.length - 1;
    const group = new THREE.Group();
    const h = height(f.x, f.y);
    group.position.set(f.x * L, h, f.y * L);
    group.scale.setScalar(k);
    if (last && stage.id === 'lake') {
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
    } else if (last) {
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
      b.position.set(x * L, stage.level + 0.02 * k, j * L);
      b.scale.setScalar(k);
      scene.add(b);
    }
  }

  const camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.1 * k, 120 * k);
  const cx = (stage.nx - 1) * L;
  const cz = (stage.ny - 1) * L;
  // from behind the drop point: the drop near, the beach and the finish far, the whole stage in frame
  camera.position.set(look.eye[0] * cx, look.eye[1] * k, look.eye[2] * cz);
  camera.lookAt(look.target[0] * cx, look.target[1] * k, look.target[2] * cz);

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
    setMass(level) {
      const n = look.normalScale;
      (water.material as THREE.ShaderMaterial).uniforms.normalScale!.value = n[Math.min(level, n.length - 1)]!;
    },
    setBest(runUp) {
      setTerrainMarks(terrain, runUp === null ? [] : [{ height: stage.level + runUp, color: 0xffffff, region: stage.targetShore }]);
    },
    pick(nx, ny) {
      raycaster.setFromCamera(new THREE.Vector2(nx, ny), camera);
      const hit = raycaster.ray.intersectPlane(plane, new THREE.Vector3());
      if (!hit) return null;
      const x = hit.x / L;
      const y = hit.z / L;
      return x >= 0 && y >= 0 && x <= stage.nx - 1 && y <= stage.ny - 1 ? [x, y] : null;
    },
    tick(seconds) {
      clock += seconds;
      const s = markerFree ? 1 + 0.08 * Math.sin(clock * 5) : 1;
      marker.scale.setScalar(s * k);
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
