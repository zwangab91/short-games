/* WaterRef: a line-for-line TypeScript twin of spikes/water-ref/water_ref.py on Float64Array.
   Runs in Node. For tests and tuning sweeps; too slow for play at full resolution.

   Layout: cell (x, y) is index y * nx + x. fx[i] is the flow through the +x face of cell i (zero
   in the last column, which is the outer wall); fy[i] is the flow through its +y face (zero in the
   last row). The reference stores fx as ny x (nx - 1); the values are the same.

   step() repeats the reference's operations in the reference's order, so that results agree to
   rounding. Do not "simplify" an expression here without rerunning test 1 (water/test/ref.test.ts).

   Extras beyond the reference (none of them changes step() when unused): sources and drains,
   bed edits, and the high-water record that Big Wave scores from. The GPU solver has the same. */
import { cellsInShape, preciseSum, sourceField, splashWeights, type BedShape, type Source } from './shapes';

export const GRAVITY = 9.81;

export interface WaterRefOptions {
  nx: number;
  ny: number;
  /** Cell size L in metres. */
  cell: number;
  bed: Float64Array;
  depth: Float64Array;
  /** 1/s. Default 0. */
  friction?: number;
  /** Default 9.81. */
  g?: number;
  /** Depth (m) above which a cell counts as wet for the high-water record. Default 0.005 x cell (0.02 m at 4 m cells, as in water_ref.py's run-up check). */
  wetDepth?: number;
}

export class WaterRef {
  readonly nx: number;
  readonly ny: number;
  readonly cell: number;
  readonly friction: number;
  readonly g: number;
  readonly wetDepth: number;
  readonly bed: Float64Array;
  readonly depth: Float64Array;
  readonly fx: Float64Array;
  readonly fy: Float64Array;
  /** Highest bed height that has been wet since the last reset, per cell; -Infinity where never wet. */
  readonly highWater: Float64Array;
  /** Simulated seconds and whole steps run so far. */
  t = 0;
  steps = 0;

  private readonly H: Float64Array;
  private readonly k: Float64Array;
  private readonly sources = new Map<string, Source>();
  private source: Float64Array | null = null;

  constructor(opts: WaterRefOptions) {
    const { nx, ny } = opts;
    if (opts.bed.length !== nx * ny || opts.depth.length !== nx * ny) throw new Error('WaterRef: bed and depth must have nx * ny entries');
    this.nx = nx;
    this.ny = ny;
    this.cell = opts.cell;
    this.friction = opts.friction ?? 0;
    this.g = opts.g ?? GRAVITY;
    this.wetDepth = opts.wetDepth ?? 0.005 * opts.cell;
    this.bed = Float64Array.from(opts.bed);
    this.depth = Float64Array.from(opts.depth);
    this.fx = new Float64Array(nx * ny);
    this.fy = new Float64Array(nx * ny);
    this.highWater = new Float64Array(nx * ny).fill(-Infinity);
    this.H = new Float64Array(nx * ny);
    this.k = new Float64Array(nx * ny);
    this.recordHighWater();
  }

  /** Largest stable step for the current water: CFL * L / sqrt(2 g dmax). */
  maxDt(cfl = 0.5): number {
    let dmax = 0;
    for (let i = 0; i < this.depth.length; i++) if (this.depth[i]! > dmax) dmax = this.depth[i]!;
    dmax = Math.max(dmax, 1e-6);
    return (cfl * this.cell) / Math.sqrt(2.0 * this.g * dmax);
  }

  step(dt: number): void {
    const { nx, ny, g } = this;
    const L = this.cell;
    const b = this.bed;
    const d = this.depth;
    const H = this.H;
    const fx = this.fx;
    const fy = this.fy;
    const k = this.k;
    const n = nx * ny;

    // 1. H = b + d
    for (let i = 0; i < n; i++) H[i] = b[i]! + d[i]!;

    // 2. accelerate every interior face; the face's cross-section follows the local depth
    const damp = Math.max(0.0, 1.0 - this.friction * dt);
    const dtg = dt * g;
    for (let y = 0; y < ny; y++) {
      const row = y * nx;
      for (let x = 0; x < nx - 1; x++) {
        const i = row + x;
        const j = i + 1;
        const Ha = H[i]!;
        const Hb = H[j]!;
        const ax = (d[i]! > 0 || d[j]! > 0 ? Math.max(0.0, Math.max(Ha, Hb) - Math.max(b[i]!, b[j]!)) : 0) * L;
        fx[i] = ax === 0 ? 0.0 : (fx[i]! + ((dtg * ax * (Ha - Hb)) / L)) * damp;
      }
      fx[row + nx - 1] = 0;
    }
    for (let y = 0; y < ny - 1; y++) {
      const row = y * nx;
      for (let x = 0; x < nx; x++) {
        const i = row + x;
        const j = i + nx;
        const Ha = H[i]!;
        const Hb = H[j]!;
        const ay = (d[i]! > 0 || d[j]! > 0 ? Math.max(0.0, Math.max(Ha, Hb) - Math.max(b[i]!, b[j]!)) : 0) * L;
        fy[i] = ay === 0 ? 0.0 : (fy[i]! + ((dtg * ay * (Ha - Hb)) / L)) * damp;
      }
    }
    fy.fill(0, (ny - 1) * nx);

    // 3. limiter: no cell gives away more than it holds this step
    const LL = L * L;
    for (let y = 0; y < ny; y++) {
      for (let x = 0; x < nx; x++) {
        const i = y * nx + x;
        let out = 0;
        if (x < nx - 1) out += Math.max(fx[i]!, 0);
        if (x > 0) out += Math.max(-fx[i - 1]!, 0);
        if (y < ny - 1) out += Math.max(fy[i]!, 0);
        if (y > 0) out += Math.max(-fy[i - nx]!, 0);
        k[i] = out * dt > d[i]! * L * L ? (d[i]! * L * L) / (out * dt) : 1;
      }
    }
    // each face is limited by its donor cell
    for (let y = 0; y < ny; y++) {
      for (let x = 0; x < nx - 1; x++) {
        const i = y * nx + x;
        const f = fx[i]!;
        fx[i] = f > 0 ? f * k[i]! : f * k[i + 1]!;
      }
    }
    for (let y = 0; y < ny - 1; y++) {
      for (let x = 0; x < nx; x++) {
        const i = y * nx + x;
        const f = fy[i]!;
        fy[i] = f > 0 ? f * k[i]! : f * k[i + nx]!;
      }
    }

    // 4. move the water
    for (let y = 0; y < ny; y++) {
      for (let x = 0; x < nx; x++) {
        const i = y * nx + x;
        let net = 0;
        if (x < nx - 1) net -= fx[i]!;
        if (x > 0) net += fx[i - 1]!;
        if (y < ny - 1) net -= fy[i]!;
        if (y > 0) net += fy[i - nx]!;
        d[i] = Math.max(0.0, d[i]! + (dt * net) / LL);
      }
    }

    // extras: sources and drains, then the high-water record
    const src = this.source;
    if (src) for (let i = 0; i < n; i++) if (src[i] !== 0) d[i] = Math.max(0, d[i]! + dt * src[i]!);
    this.recordHighWater();
    this.t += dt;
    this.steps++;
  }

  /** Total water volume in m^3. */
  volume(): number {
    return preciseSum(this.depth) * this.cell * this.cell;
  }

  /** Add `volume` m^3 as a Gaussian mound centred on cell (cx, cy), as water_ref.py does. */
  splash(cx: number, cy: number, volume: number, radius: number): void {
    const { w, sum } = splashWeights(this.nx, this.ny, cx, cy, radius);
    const L = this.cell;
    const den = sum * L * L;
    for (let i = 0; i < w.length; i++) this.depth[i] = this.depth[i]! + (volume * w[i]!) / den;
    this.recordHighWater();
  }

  /** depth = max(0, level - bed) everywhere. */
  fillToLevel(level: number): void {
    for (let i = 0; i < this.depth.length; i++) this.depth[i] = Math.max(0, level - this.bed[i]!);
    this.fx.fill(0);
    this.fy.fill(0);
    this.recordHighWater();
  }

  /** Add (or with a negative rate, remove) water in a disc, in m^3/s, until cleared. */
  setSource(id: string, cx: number, cy: number, radius: number, rate: number): void {
    this.sources.set(id, { cx, cy, radius, rate });
    this.source = sourceField(this.nx, this.ny, this.cell, this.sources.values());
  }

  clearSource(id: string): void {
    this.sources.delete(id);
    this.source = this.sources.size ? sourceField(this.nx, this.ny, this.cell, this.sources.values()) : null;
  }

  /** Raise or lower the bed inside a shape. Depth is untouched, so the volume of water does not change. */
  editBed(shape: BedShape, deltaMetres: number): void {
    for (const i of cellsInShape(this.nx, this.ny, shape)) this.bed[i] = this.bed[i]! + deltaMetres;
  }

  resetHighWater(): void {
    this.highWater.fill(-Infinity);
    this.recordHighWater();
  }

  /** Highest wet bed in a region (inclusive cell bounds), from the high-water record. -Infinity if none. */
  highestWetBed(region?: { x0: number; y0: number; x1: number; y1: number }): number {
    const r = region ?? { x0: 0, y0: 0, x1: this.nx - 1, y1: this.ny - 1 };
    let top = -Infinity;
    for (let y = Math.max(0, r.y0); y <= Math.min(this.ny - 1, r.y1); y++)
      for (let x = Math.max(0, r.x0); x <= Math.min(this.nx - 1, r.x1); x++) top = Math.max(top, this.highWater[y * this.nx + x]!);
    return top;
  }

  private recordHighWater(): void {
    const hw = this.highWater;
    const d = this.depth;
    const b = this.bed;
    const wet = this.wetDepth;
    for (let i = 0; i < d.length; i++) if (d[i]! > wet && b[i]! > hw[i]!) hw[i] = b[i]!;
  }
}
