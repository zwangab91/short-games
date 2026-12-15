/* WaterSim: the reference step on the GPU (docs/water-core.md, sections 4 and 5).

   The three solver passes (FLUX, LIMIT, MOVE) are the shaders of spikes/water-gpu/index.html,
   ported unchanged; they run through three.js render targets so the game's renderer keeps track
   of GL state. Extra passes, each run only when needed: SOURCE (pumps, drains, rain), SPLASH,
   FILL, UPLOAD, HIGHWATER (every step), and the STATS reduction and PROBE gather for readbacks.

   State: RGBA32F, R depth (m), G flow through the +x face (m^3/s), B flow through the +y face,
   A the limiter k. Bed: R32F, metres. High water: RGBA32F, R = highest wet bed so far, -1e30
   where never wet. Positions and radii are in cells, as everywhere in @short/water. */
import * as THREE from 'three';
import { cellsInShape, sourceField, splashWeights, type BedShape, type Source } from './shapes';
import { GRAVITY } from './ref';

export interface WaterOptions {
  nx: number;
  ny: number;
  /** Cell size L in metres. */
  cell: number;
  /** The fixed solver step in seconds, chosen at set-up (docs/water-core.md, section 5). */
  dt: number;
  /** 1/s. Default 0. */
  friction?: number;
  /** Default 9.81. */
  g?: number;
  /** Depth (m) above which a cell counts as wet for the high-water record. Default 0.005 x cell, as WaterRef. */
  wetDepth?: number;
  /**
   * The deepest water `dt` was sized for. When given, every half second of simulated time the sim
   * reads its maximum depth and, if the water is deeper than this, runs two half steps per step
   * from then on and logs it. Omit to turn the guard off.
   */
  guardDepth?: number;
}

export interface WaterStats {
  /** m^3 in the region. */
  volume: number;
  /** Deepest water in the region, m. */
  maxDepth: number;
  /** Highest bed height in the region that has been wet since the last reset, m. -Infinity if none. */
  highestWetBed: number;
}

export interface Region {
  /** Inclusive cell bounds. */
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const NEVER = -1e30;
const BLOCK = 8;

const VERT = /* glsl */ `
in vec3 position;
void main() { gl_Position = vec4(position.xy, 0., 1.); }`;

const HEAD = /* glsl */ `
precision highp float; precision highp int; precision highp sampler2D;
out vec4 o;
`;

/* ---- the three solver passes, as in spikes/water-gpu/index.html ---- */
const COMMON = HEAD + /* glsl */ `
uniform sampler2D S, T; uniform float dt, L, g, friction; uniform ivec2 N;
float bed(ivec2 c){ return texelFetch(T, c, 0).r; }
vec4 st(ivec2 c){ return texelFetch(S, c, 0); }
float faceDepth(float Ha, float Hb, float ba, float bb, float da, float db){
  return (da > 0. || db > 0.) ? max(0., max(Ha, Hb) - max(ba, bb)) : 0.; }`;

const FLUX = COMMON + /* glsl */ `
void main(){
  ivec2 c = ivec2(gl_FragCoord.xy); vec4 s = st(c); float b = bed(c), H = b + s.r;
  float damp = max(0., 1. - friction * dt), fx = 0., fy = 0.;
  if (c.x < N.x - 1){ ivec2 n = c + ivec2(1,0); float dn = st(n).r, bn = bed(n), Hn = bn + dn;
    float a = faceDepth(H, Hn, b, bn, s.r, dn) * L; fx = a > 0. ? (s.g + dt * g * a * (H - Hn) / L) * damp : 0.; }
  if (c.y < N.y - 1){ ivec2 n = c + ivec2(0,1); float dn = st(n).r, bn = bed(n), Hn = bn + dn;
    float a = faceDepth(H, Hn, b, bn, s.r, dn) * L; fy = a > 0. ? (s.b + dt * g * a * (H - Hn) / L) * damp : 0.; }
  o = vec4(s.r, fx, fy, 1.);
}`;

const LIMIT = COMMON + /* glsl */ `
void main(){
  ivec2 c = ivec2(gl_FragCoord.xy); vec4 s = st(c);
  float outflow = max(s.g, 0.) + max(s.b, 0.);
  if (c.x > 0) outflow += max(-st(c - ivec2(1,0)).g, 0.);
  if (c.y > 0) outflow += max(-st(c - ivec2(0,1)).b, 0.);
  float k = (outflow * dt > s.r * L * L) ? s.r * L * L / (outflow * dt) : 1.;
  o = vec4(s.r, s.g, s.b, k);
}`;

const MOVE = COMMON + /* glsl */ `
float lim(float f, float kHere, float kThere){ return f > 0. ? f * kHere : f * kThere; }
void main(){
  ivec2 c = ivec2(gl_FragCoord.xy); vec4 s = st(c);
  float fx = 0., fy = 0., net = 0.;
  if (c.x < N.x - 1){ fx = lim(s.g, s.a, st(c + ivec2(1,0)).a); net -= fx; }
  if (c.y < N.y - 1){ fy = lim(s.b, s.a, st(c + ivec2(0,1)).a); net -= fy; }
  if (c.x > 0){ vec4 l = st(c - ivec2(1,0)); net += lim(l.g, l.a, s.a); }
  if (c.y > 0){ vec4 d = st(c - ivec2(0,1)); net += lim(d.b, d.a, s.a); }
  o = vec4(max(0., s.r + dt * net / (L * L)), fx, fy, 1.);
}`;

/* ---- extra passes ---- */
const SOURCE = HEAD + /* glsl */ `
uniform sampler2D S, Q; uniform float dt;
void main(){ ivec2 c = ivec2(gl_FragCoord.xy); vec4 s = texelFetch(S, c, 0); float q = texelFetch(Q, c, 0).r;
  o = vec4(max(0., s.r + dt * q), s.g, s.b, s.a); }`;

const SPLASH = HEAD + /* glsl */ `
uniform sampler2D S; uniform vec2 centre; uniform float den, scale;
void main(){ ivec2 c = ivec2(gl_FragCoord.xy); vec4 s = texelFetch(S, c, 0); vec2 d = vec2(c) - centre;
  o = vec4(s.r + scale * exp(-(d.x * d.x + d.y * d.y) / den), s.g, s.b, s.a); }`;

const FILL = HEAD + /* glsl */ `
uniform sampler2D T; uniform float level;
void main(){ ivec2 c = ivec2(gl_FragCoord.xy); o = vec4(max(0., level - texelFetch(T, c, 0).r), 0., 0., 1.); }`;

const UPLOAD = HEAD + /* glsl */ `
uniform sampler2D D;
void main(){ ivec2 c = ivec2(gl_FragCoord.xy); o = vec4(max(0., texelFetch(D, c, 0).r), 0., 0., 1.); }`;

const HIGHWATER = HEAD + /* glsl */ `
uniform sampler2D S, T, W; uniform float wet;
void main(){ ivec2 c = ivec2(gl_FragCoord.xy); float hw = texelFetch(W, c, 0).r, b = texelFetch(T, c, 0).r;
  if (texelFetch(S, c, 0).r > wet && b > hw) hw = b;
  o = vec4(hw, 0., 0., 1.); }`;

const CLEAR = HEAD + /* glsl */ `
uniform vec4 value;
void main(){ o = value; }`;

/* First reduction level: BLOCK x BLOCK cells per texel, masked to the region. R sum of depth, G max depth, B max high water. */
const STATS0 = HEAD + /* glsl */ `
uniform sampler2D S, W; uniform ivec4 R; uniform ivec2 N;
void main(){
  ivec2 base = ivec2(gl_FragCoord.xy) * ${BLOCK};
  float sum = 0., mx = 0., hw = ${NEVER.toExponential()};
  for (int j = 0; j < ${BLOCK}; j++) for (int i = 0; i < ${BLOCK}; i++) {
    ivec2 c = base + ivec2(i, j);
    if (c.x < R.x || c.y < R.y || c.x > R.z || c.y > R.w || c.x >= N.x || c.y >= N.y) continue;
    float d = texelFetch(S, c, 0).r; sum += d; mx = max(mx, d); hw = max(hw, texelFetch(W, c, 0).r);
  }
  o = vec4(sum, mx, hw, 1.);
}`;

const STATSN = HEAD + /* glsl */ `
uniform sampler2D S; uniform ivec2 N;
void main(){
  ivec2 base = ivec2(gl_FragCoord.xy) * ${BLOCK};
  float sum = 0., mx = 0., hw = ${NEVER.toExponential()};
  for (int j = 0; j < ${BLOCK}; j++) for (int i = 0; i < ${BLOCK}; i++) {
    ivec2 c = base + ivec2(i, j);
    if (c.x >= N.x || c.y >= N.y) continue;
    vec4 v = texelFetch(S, c, 0); sum += v.r; mx = max(mx, v.g); hw = max(hw, v.b);
  }
  o = vec4(sum, mx, hw, 1.);
}`;

/* Gather: texel i of the output holds the state at the cell named by texel i of P, plus the bed in A. */
const PROBE = HEAD + /* glsl */ `
uniform sampler2D S, T, P;
void main(){ ivec2 c = ivec2(texelFetch(P, ivec2(gl_FragCoord.xy), 0).xy + 0.5);
  vec4 s = texelFetch(S, c, 0); o = vec4(s.r, s.g, s.b, texelFetch(T, c, 0).r); }`;

function floatTarget(w: number, h: number): THREE.WebGLRenderTarget {
  return new THREE.WebGLRenderTarget(w, h, {
    type: THREE.FloatType,
    format: THREE.RGBAFormat,
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    generateMipmaps: false,
    depthBuffer: false,
    stencilBuffer: false,
  });
}

function redTexture(w: number, h: number, data: Float32Array): THREE.DataTexture {
  const t = new THREE.DataTexture(data, w, h, THREE.RedFormat, THREE.FloatType);
  t.minFilter = THREE.NearestFilter;
  t.magFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}

export class WaterSim {
  readonly nx: number;
  readonly ny: number;
  readonly cell: number;
  readonly dt: number;
  readonly friction: number;
  readonly g: number;
  readonly wetDepth: number;
  /** Solver sub-steps per step: 1, or 2 once the depth guard has tripped. */
  substeps = 1;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly state: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
  private readonly high: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
  private cur = 0;
  private hcur = 0;
  private readonly bed: Float32Array;
  private readonly bedTex: THREE.DataTexture;
  private readonly upload: THREE.DataTexture;
  private sourceTex: THREE.DataTexture | null = null;
  private readonly sources = new Map<string, Source>();
  private readonly statLevels: THREE.WebGLRenderTarget[] = [];
  private probeTarget: THREE.WebGLRenderTarget | null = null;
  private probeTex: THREE.DataTexture | null = null;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly quad: THREE.Mesh;
  private readonly mats: Record<string, THREE.RawShaderMaterial> = {};
  private stepCount = 0;
  private readonly guardDepth: number | undefined;
  private readonly guardEvery: number;
  private guardBusy = false;

  static supported(renderer: THREE.WebGLRenderer): boolean {
    const gl = renderer.getContext();
    return typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext && renderer.extensions.has('EXT_color_buffer_float');
  }

  constructor(renderer: THREE.WebGLRenderer, opts: WaterOptions) {
    if (!WaterSim.supported(renderer)) throw new Error('WaterSim needs WebGL2 with EXT_color_buffer_float');
    renderer.extensions.get('EXT_color_buffer_float');
    this.renderer = renderer;
    this.nx = opts.nx;
    this.ny = opts.ny;
    this.cell = opts.cell;
    this.dt = opts.dt;
    this.friction = opts.friction ?? 0;
    this.g = opts.g ?? GRAVITY;
    this.wetDepth = opts.wetDepth ?? 0.005 * opts.cell;
    this.guardDepth = opts.guardDepth;
    this.guardEvery = Math.max(1, Math.round(0.5 / opts.dt));
    const { nx, ny } = this;

    this.state = [floatTarget(nx, ny), floatTarget(nx, ny)];
    this.high = [floatTarget(nx, ny), floatTarget(nx, ny)];
    this.bed = new Float32Array(nx * ny);
    this.bedTex = redTexture(nx, ny, this.bed);
    this.upload = redTexture(nx, ny, new Float32Array(nx * ny));
    for (let w = nx, h = ny; ; ) {
      w = Math.ceil(w / BLOCK);
      h = Math.ceil(h / BLOCK);
      this.statLevels.push(floatTarget(w, h));
      if (w === 1 && h === 1) break;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.quad = new THREE.Mesh(geo);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
    const programs = { FLUX, LIMIT, MOVE, SOURCE, SPLASH, FILL, UPLOAD, HIGHWATER, CLEAR, STATS0, STATSN, PROBE };
    for (const [name, fs] of Object.entries(programs)) {
      this.mats[name] = new THREE.RawShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: VERT,
        fragmentShader: fs,
        uniforms: {
          S: { value: null }, T: { value: this.bedTex }, W: { value: null }, Q: { value: null }, D: { value: null }, P: { value: null },
          dt: { value: this.dt }, L: { value: this.cell }, g: { value: this.g }, friction: { value: this.friction },
          N: { value: new THREE.Vector2(nx, ny) }, R: { value: new THREE.Vector4() },
          centre: { value: new THREE.Vector2() }, den: { value: 1 }, scale: { value: 0 }, level: { value: 0 },
          wet: { value: this.wetDepth }, value: { value: new THREE.Vector4() },
        },
        blending: THREE.NoBlending,
        depthTest: false,
        depthWrite: false,
      });
    }
    this.fill(this.state[0], 'CLEAR', { value: new THREE.Vector4(0, 0, 0, 1) });
    this.fill(this.state[1], 'CLEAR', { value: new THREE.Vector4(0, 0, 0, 1) });
    this.resetHighWater();
  }

  /** Simulation steps run so far (whole steps of dt). */
  get steps(): number {
    return this.stepCount;
  }

  /** The current state texture. It changes every step (ping-pong): read it when you draw, not once. */
  get stateTexture(): THREE.Texture {
    return this.state[this.cur].texture;
  }

  get bedTexture(): THREE.Texture {
    return this.bedTex;
  }

  /** The current high-water texture (R channel; -1e30 where never wet). Changes every step, like stateTexture. */
  get highWaterTexture(): THREE.Texture {
    return this.high[this.hcur].texture;
  }

  /** A copy of the bed as the sim holds it. */
  getBed(): Float32Array {
    return this.bed.slice();
  }

  setBed(heights: ArrayLike<number>): void {
    if (heights.length !== this.bed.length) throw new Error('setBed: expected nx * ny heights');
    this.bed.set(heights);
    this.bedTex.needsUpdate = true;
  }

  setDepth(depth: ArrayLike<number>): void {
    if (depth.length !== this.bed.length) throw new Error('setDepth: expected nx * ny depths');
    (this.upload.image.data as Float32Array).set(depth);
    this.upload.needsUpdate = true;
    this.pass('UPLOAD', { D: this.upload });
    this.recordHighWater();
  }

  /** depth = max(0, level - bed), all flow stopped. */
  fillToLevel(level: number): void {
    this.pass('FILL', { level });
    this.recordHighWater();
  }

  /** Add `volume` m^3 as a Gaussian mound centred on cell (cx, cy), radius in cells, as WaterRef does. */
  splash(cx: number, cy: number, volume: number, radius: number): void {
    const { sum } = splashWeights(this.nx, this.ny, cx, cy, radius);
    this.pass('SPLASH', {
      centre: new THREE.Vector2(cx, cy),
      den: 2.0 * radius ** 2,
      scale: volume / (sum * this.cell * this.cell),
    });
    this.recordHighWater();
  }

  /** Add (or with a negative rate, remove) water in a disc, in m^3/s, until cleared. Pumps, drains, rain. */
  setSource(id: string, cx: number, cy: number, radius: number, rate: number): void {
    this.sources.set(id, { cx, cy, radius, rate });
    this.rebuildSources();
  }

  clearSource(id: string): void {
    this.sources.delete(id);
    this.rebuildSources();
  }

  /** Raise or lower the bed inside a shape (cells within `radius` cells of a point or a segment). Water depth is untouched. */
  editBed(shape: BedShape, deltaMetres: number): void {
    for (const i of cellsInShape(this.nx, this.ny, shape)) this.bed[i] = this.bed[i]! + deltaMetres;
    this.bedTex.needsUpdate = true;
  }

  /** Run whole steps of the fixed dt. */
  step(count = 1): void {
    for (let n = 0; n < count; n++) {
      const sub = this.substeps;
      for (let s = 0; s < sub; s++) this.solverStep(this.dt / sub);
      this.stepCount++;
      if (this.guardDepth !== undefined && this.stepCount % this.guardEvery === 0) this.checkGuard();
    }
  }

  resetHighWater(): void {
    this.fill(this.high[this.hcur], 'CLEAR', { value: new THREE.Vector4(NEVER, 0, 0, 1) });
    this.recordHighWater();
  }

  /** Depth at chosen cells. Asynchronous: the answer describes the state when this was called. */
  async probe(cells: [number, number][]): Promise<Float32Array> {
    const all = await this.probeAll(cells);
    const out = new Float32Array(cells.length);
    for (let i = 0; i < cells.length; i++) out[i] = all[4 * i]!;
    return out;
  }

  /** Depth, fx, fy and bed at chosen cells, four floats per cell. Asynchronous, like probe(). */
  async probeAll(cells: [number, number][]): Promise<Float32Array> {
    const n = Math.max(1, cells.length);
    if (!this.probeTarget || this.probeTarget.width < n) {
      this.probeTarget?.dispose();
      this.probeTex?.dispose();
      const w = Math.max(n, 16);
      this.probeTarget = floatTarget(w, 1);
      const t = new THREE.DataTexture(new Float32Array(w * 4), w, 1, THREE.RGBAFormat, THREE.FloatType);
      t.minFilter = t.magFilter = THREE.NearestFilter;
      t.generateMipmaps = false;
      this.probeTex = t;
    }
    const data = this.probeTex!.image.data as Float32Array;
    data.fill(0);
    cells.forEach(([x, y], i) => {
      data[4 * i] = Math.max(0, Math.min(this.nx - 1, Math.round(x)));
      data[4 * i + 1] = Math.max(0, Math.min(this.ny - 1, Math.round(y)));
    });
    this.probeTex!.needsUpdate = true;
    this.draw(this.probeTarget, 'PROBE', { S: this.state[this.cur].texture, P: this.probeTex });
    const buf = new Float32Array(this.probeTarget.width * 4);
    await this.renderer.readRenderTargetPixelsAsync(this.probeTarget, 0, 0, this.probeTarget.width, 1, buf);
    return buf.subarray(0, cells.length * 4);
  }

  /** Totals reduced on the GPU and read back as one pixel. Region bounds are inclusive cells. */
  async stats(region?: Region): Promise<WaterStats> {
    const r = region ?? { x0: 0, y0: 0, x1: this.nx - 1, y1: this.ny - 1 };
    this.reduce(r);
    const last = this.statLevels[this.statLevels.length - 1]!;
    const buf = new Float32Array(4);
    await this.renderer.readRenderTargetPixelsAsync(last, 0, 0, 1, 1, buf);
    return this.statsFrom(buf);
  }

  /** The same as stats(), read back at once. Stalls the GPU: tests and tools only. */
  statsNow(region?: Region): WaterStats {
    const r = region ?? { x0: 0, y0: 0, x1: this.nx - 1, y1: this.ny - 1 };
    this.reduce(r);
    const last = this.statLevels[this.statLevels.length - 1]!;
    const buf = new Float32Array(4);
    this.renderer.readRenderTargetPixels(last, 0, 0, 1, 1, buf);
    return this.statsFrom(buf);
  }

  /** The whole state, RGBA per cell, read at once. Stalls the GPU: tests and tools only, never during play. */
  readState(): Float32Array {
    const buf = new Float32Array(this.nx * this.ny * 4);
    this.renderer.readRenderTargetPixels(this.state[this.cur], 0, 0, this.nx, this.ny, buf);
    return buf;
  }

  /** The whole high-water record, RGBA per cell (R used). Tests and tools only. */
  readHighWater(): Float32Array {
    const buf = new Float32Array(this.nx * this.ny * 4);
    this.renderer.readRenderTargetPixels(this.high[this.hcur], 0, 0, this.nx, this.ny, buf);
    return buf;
  }

  dispose(): void {
    for (const t of [...this.state, ...this.high, ...this.statLevels]) t.dispose();
    this.probeTarget?.dispose();
    this.probeTex?.dispose();
    this.bedTex.dispose();
    this.upload.dispose();
    this.sourceTex?.dispose();
    for (const m of Object.values(this.mats)) m.dispose();
    this.quad.geometry.dispose();
  }

  /* ------------------------------------------------------------------ internals */

  private solverStep(dt: number): void {
    const [A, B] = this.cur === 0 ? this.state : [this.state[1], this.state[0]];
    this.draw(B, 'FLUX', { S: A.texture, dt });
    this.draw(A, 'LIMIT', { S: B.texture, dt });
    this.draw(B, 'MOVE', { S: A.texture, dt });
    this.cur = 1 - this.cur;
    if (this.sourceTex) this.pass('SOURCE', { Q: this.sourceTex, dt });
    this.recordHighWater();
  }

  /** Run a pass that reads the current state and replaces it. */
  private pass(name: string, uniforms: Record<string, unknown>): void {
    const src = this.state[this.cur];
    const dst = this.state[1 - this.cur];
    this.draw(dst, name, { S: src.texture, ...uniforms });
    this.cur = 1 - this.cur;
  }

  private recordHighWater(): void {
    const src = this.high[this.hcur];
    const dst = this.high[1 - this.hcur];
    this.draw(dst, 'HIGHWATER', { S: this.state[this.cur].texture, W: src.texture });
    this.hcur = 1 - this.hcur;
  }

  private fill(target: THREE.WebGLRenderTarget, name: string, uniforms: Record<string, unknown>): void {
    this.draw(target, name, uniforms);
  }

  private reduce(r: Region): void {
    const levels = this.statLevels;
    this.draw(levels[0]!, 'STATS0', {
      S: this.state[this.cur].texture,
      W: this.high[this.hcur].texture,
      R: new THREE.Vector4(Math.floor(r.x0), Math.floor(r.y0), Math.floor(r.x1), Math.floor(r.y1)),
      N: new THREE.Vector2(this.nx, this.ny),
    });
    for (let i = 1; i < levels.length; i++) {
      const prev = levels[i - 1]!;
      this.draw(levels[i]!, 'STATSN', { S: prev.texture, N: new THREE.Vector2(prev.width, prev.height) });
    }
  }

  private statsFrom(buf: Float32Array): WaterStats {
    return {
      volume: buf[0]! * this.cell * this.cell,
      maxDepth: buf[1]!,
      highestWetBed: buf[2]! < NEVER / 10 ? -Infinity : buf[2]!,
    };
  }

  private rebuildSources(): void {
    this.sourceTex?.dispose();
    this.sourceTex = null;
    if (this.sources.size === 0) return;
    const field = sourceField(this.nx, this.ny, this.cell, this.sources.values());
    this.sourceTex = redTexture(this.nx, this.ny, Float32Array.from(field));
  }

  private checkGuard(): void {
    if (this.guardBusy || this.substeps > 1 || this.guardDepth === undefined) return;
    this.guardBusy = true;
    const limit = this.guardDepth;
    this.stats()
      .then((s) => {
        if (s.maxDepth > limit && this.substeps === 1) {
          this.substeps = 2;
          console.warn(`[water] depth ${s.maxDepth.toFixed(3)} m exceeds the ${limit} m that dt ${this.dt} s was sized for: running two half steps per step from step ${this.stepCount}`);
        }
      })
      .catch(() => {})
      .finally(() => {
        this.guardBusy = false;
      });
  }

  private draw(target: THREE.WebGLRenderTarget, name: string, uniforms: Record<string, unknown>): void {
    const mat = this.mats[name]!;
    for (const [k, v] of Object.entries(uniforms)) {
      const u = mat.uniforms[k];
      if (!u) throw new Error(`water: pass ${name} has no uniform ${k}`);
      u.value = v;
    }
    if (mat.uniforms.N && !('N' in uniforms)) mat.uniforms.N.value = new THREE.Vector2(this.nx, this.ny);
    this.quad.material = mat;
    const r = this.renderer;
    const prevTarget = r.getRenderTarget();
    const prevAuto = r.autoClear;
    const prevXr = r.xr.enabled;
    r.autoClear = false;
    r.xr.enabled = false;
    r.setRenderTarget(target);
    r.render(this.scene, this.camera);
    r.setRenderTarget(prevTarget);
    r.autoClear = prevAuto;
    r.xr.enabled = prevXr;
  }
}
