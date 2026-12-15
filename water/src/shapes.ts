/* Shapes shared by the CPU twin and the GPU solver, so that both edit exactly the same cells.
   Every position and radius in @short/water is in cells (fractional allowed): x runs along nx,
   y along ny, cell (i, j) has its centre at (i, j). Heights and depths are metres. */

export interface BedShape {
  kind: 'disc' | 'segment';
  x0: number;
  y0: number;
  x1?: number;
  y1?: number;
  radius: number;
}

/** Distance from (px, py) to the shape's centre line: a point for a disc, a segment otherwise. */
function distance(shape: BedShape, px: number, py: number): number {
  if (shape.kind === 'disc' || shape.x1 === undefined || shape.y1 === undefined) return Math.hypot(px - shape.x0, py - shape.y0);
  const vx = shape.x1 - shape.x0;
  const vy = shape.y1 - shape.y0;
  const len2 = vx * vx + vy * vy;
  const t = len2 > 0 ? Math.max(0, Math.min(1, ((px - shape.x0) * vx + (py - shape.y0) * vy) / len2)) : 0;
  return Math.hypot(px - (shape.x0 + t * vx), py - (shape.y0 + t * vy));
}

/**
 * Indices (y * nx + x) of the cells whose centre lies within `radius` of the shape. A shape that
 * covers no cell centre still covers the cell nearest to its start, so a tiny brush always does
 * something. Cells outside the grid are ignored.
 */
export function cellsInShape(nx: number, ny: number, shape: BedShape): number[] {
  const r = Math.max(0, shape.radius);
  const xs = [shape.x0, shape.x1 ?? shape.x0];
  const ys = [shape.y0, shape.y1 ?? shape.y0];
  const xa = Math.max(0, Math.floor(Math.min(...xs) - r));
  const xb = Math.min(nx - 1, Math.ceil(Math.max(...xs) + r));
  const ya = Math.max(0, Math.floor(Math.min(...ys) - r));
  const yb = Math.min(ny - 1, Math.ceil(Math.max(...ys) + r));
  const out: number[] = [];
  for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) if (distance(shape, x, y) <= r + 1e-9) out.push(y * nx + x);
  if (out.length === 0) {
    const x = Math.round(shape.x0);
    const y = Math.round(shape.y0);
    if (x >= 0 && x < nx && y >= 0 && y < ny) out.push(y * nx + x);
  }
  return out;
}

/** A pump, drain or rain cloud: `rate` m^3/s spread evenly over the cells of a disc. */
export interface Source {
  cx: number;
  cy: number;
  radius: number;
  rate: number;
}

/**
 * Depth change per second (m/s) in every cell from a set of sources. Each source's rate is spread
 * over its cells so that their sum times the cell area is exactly the source's rate.
 */
export function sourceField(nx: number, ny: number, cell: number, sources: Iterable<Source>): Float64Array {
  const field = new Float64Array(nx * ny);
  for (const s of sources) {
    const cells = cellsInShape(nx, ny, { kind: 'disc', x0: s.cx, y0: s.cy, radius: s.radius });
    if (cells.length === 0) continue;
    const perCell = s.rate / (cells.length * cell * cell);
    for (const i of cells) field[i] += perCell;
  }
  return field;
}

/**
 * Gaussian splash weights exactly as water_ref.py builds them: w = exp(-r^2 / (2 radius^2)) over
 * the whole grid, plus their sum, so that adding volume * w / (sum * L^2) adds exactly `volume`.
 */
export function splashWeights(nx: number, ny: number, cx: number, cy: number, radius: number): { w: Float64Array; sum: number } {
  const w = new Float64Array(nx * ny);
  const den = 2.0 * radius ** 2;
  let sum = 0;
  for (let y = 0; y < ny; y++) {
    for (let x = 0; x < nx; x++) {
      const v = Math.exp(-((x - cx) ** 2 + (y - cy) ** 2) / den);
      w[y * nx + x] = v;
      sum += v;
    }
  }
  return { w, sum };
}

/** Kahan-Neumaier sum: volume checks need better than a naive running sum on big grids. */
export function preciseSum(a: ArrayLike<number>): number {
  let s = 0;
  let c = 0;
  for (let i = 0; i < a.length; i++) {
    const v = a[i]!;
    const t = s + v;
    c += Math.abs(s) >= Math.abs(v) ? s - t + v : v - t + s;
    s = t;
  }
  return s + c;
}
