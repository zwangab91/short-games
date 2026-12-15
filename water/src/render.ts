/* Materials that draw straight from WaterSim's textures (docs/water-core.md, section 6).

   Both meshes are grids with one vertex per cell, in metres: cell (i, j) sits at world
   (i * cell, height, j * cell), so grid x is world x and grid y is world z, with y up. The vertex
   shaders read the bed and the water on the GPU every frame; nothing is copied back.

   Colours are sRGB and written as they are (no tone mapping), which keeps the look predictable. */
import * as THREE from 'three';
import type { WaterSim } from './gpu';

/** A colour uniform holding the hex value's sRGB components unchanged (these shaders write sRGB directly). */
function srgb(hex: number): THREE.Vector3 {
  return new THREE.Vector3(((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255);
}

function gridGeometry(nx: number, ny: number, cell: number): THREE.BufferGeometry {
  const pos = new Float32Array(nx * ny * 3);
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const k = 3 * (j * nx + i);
      pos[k] = i * cell;
      pos[k + 2] = j * cell;
    }
  const idx = new Uint32Array((nx - 1) * (ny - 1) * 6);
  let p = 0;
  for (let j = 0; j < ny - 1; j++)
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i;
      const b = a + 1;
      const c = a + nx;
      const d = c + 1;
      idx.set([a, c, b, b, c, d], p);
      p += 6;
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}

const CELL_OF = /* glsl */ `
ivec2 cellOf(vec3 p){ return clamp(ivec2(round(p.x / L), round(p.z / L)), ivec2(0), N - 1); }`;

const SKY = /* glsl */ `
uniform vec3 horizon, zenith, sunDir;
vec3 skyColour(vec3 r){ return mix(horizon, zenith, pow(clamp(r.y, 0., 1.), 0.6)); }`;

/* ------------------------------------------------------------------ water */

const WATER_VS = /* glsl */ `
uniform sampler2D S, T; uniform float L, wet, normalScale; uniform ivec2 N;
out vec3 vWorld; out vec3 vNormal; out float vDepth; out float vWet; out float vFoam;
${CELL_OF}
float surf(ivec2 c, float fallback){
  c = clamp(c, ivec2(0), N - 1);
  float d = texelFetch(S, c, 0).r;
  return d > wet ? texelFetch(T, c, 0).r + d : fallback;
}
void main(){
  ivec2 c = cellOf(position);
  vec4 s = texelFetch(S, c, 0);
  float b = texelFetch(T, c, 0).r, d = s.r;
  bool isWet = d > wet;
  float h = b + d;
  if (!isWet) {
    // A dry vertex continues the neighbouring water level, tucked just under the bed, so the
    // water meets the terrain at the real shoreline and never covers dry ground.
    float m = -1e30;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) m = max(m, surf(c + ivec2(i, j), -1e30));
    h = min(m, b - 0.02 * L);
  }
  float hl = surf(c - ivec2(1, 0), h), hr = surf(c + ivec2(1, 0), h);
  float hd = surf(c - ivec2(0, 1), h), hu = surf(c + ivec2(0, 1), h);
  vec2 grad = vec2(hr - hl, hu - hd) / (2. * L);
  vNormal = normalize(vec3(-grad.x * normalScale, 1., -grad.y * normalScale));
  // foam: steep surface, or water moving faster than its own wave speed (Froude number above 1)
  float speed = isWet ? length(s.gb) / (d * L) : 0.;
  float froude = isWet ? speed / sqrt(9.81 * d) : 0.;
  vFoam = isWet ? clamp(smoothstep(0.25, 0.7, length(grad)) + smoothstep(0.8, 1.6, froude), 0., 1.) : 0.;
  vDepth = d;
  vWet = isWet ? 1. : 0.;
  vec4 wp = modelMatrix * vec4(position.x, h, position.z, 1.);
  vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const WATER_FS = /* glsl */ `
uniform vec3 deepColour, shallowColour, foamColour; uniform float depthScale, foamOn;
in vec3 vWorld; in vec3 vNormal; in float vDepth; in float vWet; in float vFoam;
out vec4 fragColour;
${SKY}
void main(){
  if (vWet < 0.002) discard;
  vec3 n = normalize(vNormal);
  vec3 v = normalize(cameraPosition - vWorld);
  float fres = 0.04 + 0.96 * pow(1. - clamp(dot(n, v), 0., 1.), 5.);
  vec3 body = mix(shallowColour, deepColour, 1. - exp(-vDepth / depthScale));
  body *= 0.55 + 0.45 * clamp(dot(n, sunDir), 0., 1.);
  vec3 col = mix(body, skyColour(reflect(-v, n)), fres);
  col += vec3(1.0, 0.95, 0.85) * pow(clamp(dot(reflect(-sunDir, n), v), 0., 1.), 120.) * 0.6;
  col = mix(col, foamColour, vFoam * foamOn);
  fragColour = vec4(col, 1.);
}`;

export interface WaterSurfaceOptions {
  /** Deep-water colour. */
  color?: number;
  /** Thin-water colour. */
  shallowColor?: number;
  /** Foam on steep or fast water. Default true. */
  foam?: boolean;
  /** Depth (m) over which the colour turns from shallow to deep. Default 10 cells. About a third of the still depth looks right. */
  depthScale?: number;
  /** Steepens the surface's slopes for shading only (heights and the shoreline stay true), so that small waves read. Default 1. */
  normalScale?: number;
  sky?: { horizon?: number; zenith?: number; sun?: THREE.Vector3 };
}

export function createWaterSurface(sim: WaterSim, opts: WaterSurfaceOptions = {}): THREE.Mesh {
  const sun = (opts.sky?.sun ?? new THREE.Vector3(0.4, 0.8, 0.3)).clone().normalize();
  const mat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: WATER_VS,
    fragmentShader: WATER_FS,
    uniforms: {
      S: { value: sim.stateTexture },
      T: { value: sim.bedTexture },
      L: { value: sim.cell },
      N: { value: new THREE.Vector2(sim.nx, sim.ny) },
      wet: { value: sim.wetDepth },
      normalScale: { value: opts.normalScale ?? 1 },
      deepColour: { value: srgb(opts.color ?? 0x1f5f8b) },
      shallowColour: { value: srgb(opts.shallowColor ?? 0x5fc4c9) },
      foamColour: { value: srgb(0xf4f7f6) },
      depthScale: { value: opts.depthScale ?? 10 * sim.cell },
      foamOn: { value: opts.foam === false ? 0 : 1 },
      horizon: { value: srgb(opts.sky?.horizon ?? 0xdfeef2) },
      zenith: { value: srgb(opts.sky?.zenith ?? 0x6fa8d6) },
      sunDir: { value: sun },
    },
  });
  const mesh = new THREE.Mesh(gridGeometry(sim.nx, sim.ny, sim.cell), mat);
  mesh.frustumCulled = false;
  mesh.onBeforeRender = () => {
    mat.uniforms.S!.value = sim.stateTexture;
  };
  return mesh;
}

/* ------------------------------------------------------------------ terrain */

const TERRAIN_VS = /* glsl */ `
uniform sampler2D T, HW; uniform float L; uniform ivec2 N;
out vec3 vWorld; out float vBed; out float vWetEver; out vec2 vCell;
${CELL_OF}
void main(){
  ivec2 c = cellOf(position);
  vCell = vec2(c);
  float b = texelFetch(T, c, 0).r;
  vWetEver = texelFetch(HW, c, 0).r > -1e29 ? 1. : 0.;
  vBed = b;
  vec4 wp = modelMatrix * vec4(position.x, b, position.z, 1.);
  vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const TERRAIN_FS = /* glsl */ `
#define MAXP 8
uniform vec3 palette[MAXP]; uniform int count; uniform float lo, hi, showHigh, wetDark; uniform vec3 rock;
uniform float markH[4]; uniform vec3 markC[4]; uniform vec4 markR[4]; uniform int markN;
in vec3 vWorld; in float vBed; in float vWetEver; in vec2 vCell;
out vec4 fragColour;
${SKY}
void main(){
  vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
  if (n.y < 0.) n = -n;
  float t = clamp((vBed - lo) / max(hi - lo, 1e-6), 0., 0.9999);
  int k = int(floor(t * float(count)));
  vec3 base = palette[0];
  for (int i = 1; i < MAXP; i++) if (i == k) base = palette[i];
  base = mix(base, rock, smoothstep(0.55, 0.8, 1. - n.y));
  float light = 0.45 + 0.55 * clamp(dot(n, sunDir), 0., 1.);
  vec3 col = base * light;
  col *= mix(1., wetDark, vWetEver * showHigh);
  float w = fwidth(vBed) * 1.3;
  for (int i = 0; i < 4; i++) {
    if (i >= markN) break;
    vec4 r = markR[i];
    if (vCell.x < r.x || vCell.y < r.y || vCell.x > r.z || vCell.y > r.w) continue;
    col = mix(col, markC[i], 0.9 * (1. - smoothstep(w * 0.5, w, abs(vBed - markH[i]))));
  }
  fragColour = vec4(col, 1.);
}`;

/** A contour drawn on the terrain at a bed height: Big Wave's best-run line, a target, a flood level. */
export interface TerrainMark {
  /** Bed height, m. */
  height: number;
  color: number;
  /** Only inside these cells (inclusive). Default: everywhere. */
  region?: { x0: number; y0: number; x1: number; y1: number };
}

export interface TerrainOptions {
  /** Colours from low to high ground, in flat bands. Up to 8. */
  palette?: number[];
  /** Colour of steep slopes. */
  rock?: number;
  /** Bed heights mapped to the first and last colour. Default: the bed's range when the mesh is made. */
  range?: [number, number];
  /** Darken ground the water has reached since the last reset (the wet-sand line). Default true. */
  showHighWater?: boolean;
  /** How dark wet ground gets, 0 to 1. Default 0.62. */
  wetDarkness?: number;
  sky?: { horizon?: number; zenith?: number; sun?: THREE.Vector3 };
  /** Up to 4 contour lines; change them later with setTerrainMarks. */
  marks?: TerrainMark[];
}

/** Replace the contour lines of a mesh made by createTerrain (up to 4). */
export function setTerrainMarks(mesh: THREE.Mesh, marks: TerrainMark[]): void {
  const u = (mesh.material as THREE.ShaderMaterial).uniforms;
  const list = marks.slice(0, 4);
  u.markN!.value = list.length;
  list.forEach((m, i) => {
    u.markH!.value[i] = m.height;
    u.markC!.value[i] = srgb(m.color);
    const r = m.region ?? { x0: -1e9, y0: -1e9, x1: 1e9, y1: 1e9 };
    u.markR!.value[i] = new THREE.Vector4(r.x0, r.y0, r.x1, r.y1);
  });
}

export function createTerrain(sim: WaterSim, opts: TerrainOptions = {}): THREE.Mesh {
  const palette = (opts.palette ?? [0x8a7a5a, 0xd8c690, 0xc9b77c, 0x7fa860, 0x5d8a4a, 0x9a9387]).slice(0, 8);
  let range = opts.range;
  if (!range) {
    const bed = sim.getBed();
    let lo = Infinity;
    let hi = -Infinity;
    for (const v of bed) {
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
    range = [lo, hi];
  }
  const colours = Array.from({ length: 8 }, (_, i) => srgb(palette[Math.min(i, palette.length - 1)]!));
  const sun = (opts.sky?.sun ?? new THREE.Vector3(0.4, 0.8, 0.3)).clone().normalize();
  const mat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: TERRAIN_VS,
    fragmentShader: TERRAIN_FS,
    uniforms: {
      T: { value: sim.bedTexture },
      HW: { value: sim.highWaterTexture },
      L: { value: sim.cell },
      N: { value: new THREE.Vector2(sim.nx, sim.ny) },
      palette: { value: colours },
      count: { value: palette.length },
      lo: { value: range[0] },
      hi: { value: range[1] },
      rock: { value: srgb(opts.rock ?? 0x8b8478) },
      showHigh: { value: opts.showHighWater === false ? 0 : 1 },
      wetDark: { value: opts.wetDarkness ?? 0.62 },
      horizon: { value: srgb(opts.sky?.horizon ?? 0xdfeef2) },
      zenith: { value: srgb(opts.sky?.zenith ?? 0x6fa8d6) },
      sunDir: { value: sun },
      markH: { value: [0, 0, 0, 0] },
      markC: { value: [0, 0, 0, 0].map(() => new THREE.Vector3()) },
      markR: { value: [0, 0, 0, 0].map(() => new THREE.Vector4()) },
      markN: { value: 0 },
    },
  });
  const mesh = new THREE.Mesh(gridGeometry(sim.nx, sim.ny, sim.cell), mat);
  mesh.frustumCulled = false;
  mesh.onBeforeRender = () => {
    mat.uniforms.HW!.value = sim.highWaterTexture;
  };
  if (opts.marks) setTerrainMarks(mesh, opts.marks);
  return mesh;
}
