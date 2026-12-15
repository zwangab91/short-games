/* Small deterministic scenes for comparing the GPU solver with the CPU twin (docs/water-core.md
   section 7, test 3). Built in 64-bit floats, as the reference does. Used by the Node tests and by
   the browser check page (water/demo/check.html). */
import { WaterRef } from './ref';

export interface Scene {
  name: string;
  nx: number;
  ny: number;
  cell: number;
  dt: number;
  steps: number;
  friction: number;
  bed: Float64Array;
  /** Depth before the splash. */
  depth: Float64Array;
  splash: [cx: number, cy: number, volume: number, radius: number] | null;
  /** Cells to compare. */
  probes: [number, number][];
  /** A fresh CPU twin with the scene loaded and the splash added. */
  makeRef(): WaterRef;
}

function scene(s: Omit<Scene, 'makeRef'>): Scene {
  return {
    ...s,
    makeRef() {
      const w = new WaterRef({ nx: s.nx, ny: s.ny, cell: s.cell, bed: s.bed, depth: s.depth, friction: s.friction });
      if (s.splash) w.splash(...s.splash);
      return w;
    },
  };
}

/** Exactly spikes/water-ref/water_ref.py scenes()['islands32']. */
export function islands32(): Scene {
  const nx = 32;
  const ny = 32;
  const bed = new Float64Array(nx * ny);
  const depth = new Float64Array(nx * ny);
  for (let y = 0; y < ny; y++)
    for (let x = 0; x < nx; x++) {
      const i = y * nx + x;
      bed[i] = 1.2 * Math.sin(x / 4.0) * Math.cos(y / 5.0) + 2.0;
      depth[i] = Math.max(0.0, 2.6 - bed[i]!);
    }
  return scene({
    name: 'islands32', nx, ny, cell: 1.0, dt: 0.02, steps: 400, friction: 0.0, bed, depth, splash: [10, 12, 60.0, 2.0],
    probes: [[4, 4], [10, 12], [16, 16], [25, 7], [30, 30]],
  });
}

/** 5 m of water held behind a dam on a flat dry bed, released at t = 0; 10 s of flow. */
export function damBreak(): Scene {
  const nx = 96;
  const ny = 8;
  const bed = new Float64Array(nx * ny);
  const depth = new Float64Array(nx * ny);
  for (let y = 0; y < ny; y++) for (let x = 0; x < 32; x++) depth[y * nx + x] = 5.0;
  return scene({
    name: 'damBreak', nx, ny, cell: 1.0, dt: 0.04, steps: 250, friction: 0.0, bed, depth, splash: null,
    probes: [[0, 4], [20, 4], [31, 4], [32, 4], [45, 4], [60, 4]],
  });
}

/** A 6 m deep lake of 2 m cells with a beach rising to 20 m, a splash in the lake, friction on. */
export function beach(): Scene {
  const nx = 64;
  const ny = 16;
  const bed = new Float64Array(nx * ny);
  const depth = new Float64Array(nx * ny);
  for (let y = 0; y < ny; y++)
    for (let x = 0; x < nx; x++) {
      const i = y * nx + x;
      bed[i] = Math.min(1, Math.max(0, (x - 36) / 24)) * 20.0 + 0.3 * Math.cos(y / 2.5);
      depth[i] = Math.max(0, 6.0 - bed[i]!);
    }
  return scene({
    name: 'beach', nx, ny, cell: 2.0, dt: 0.06, steps: 400, friction: 0.02, bed, depth, splash: [10, 8, 300.0, 2.5],
    probes: [[10, 8], [30, 4], [40, 8], [45, 12], [50, 8]],
  });
}

export const allScenes = [islands32, damBreak, beach];
