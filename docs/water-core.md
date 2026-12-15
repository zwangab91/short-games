# Water core

One water simulation serves Big Wave, Low Tide and Tidewater. This file specifies it: the model,
what has been measured about it, how it runs on the GPU, the package Session C builds
(`@short/water`), the tests it must pass, and its known limits.

The oracle is `spikes/water-ref/water_ref.py`. **When another implementation disagrees with it,
the other implementation is wrong.** To change the model, change that file first, rerun
`npm run spikes`, then update this document from its output.

## 1. The model

Shallow-water flow on a regular grid, in the "virtual pipes" form (after Mei, Decaudin and Hu,
2007), with one change that matters: each pipe's cross-section is tied to the local water depth,
so waves travel at sqrt(g x depth), slow down and steepen in shallows, and stop at dry land.

State:

| Symbol | Lives on | Meaning |
|---|---|---|
| `b` | cell | bed height, metres |
| `d` | cell | water depth, metres, never negative |
| `fx` | the +x face of each cell | volume flow through that face, m^3/s, signed |
| `fy` | the +y face of each cell | the same in y |

Constants: cell size `L` (m), gravity `g` (9.81), `friction` (1/s), time step `dt` (s).

One step. Order matters: fluxes first, then depths.

```
H  = b + d                                                   # water surface
for each interior face between cells a and b:
    A  = L * faceDepth(a, b)                                 # pipe cross-section
    f  = (f + dt * g * A * (H[a] - H[b]) / L) * max(0, 1 - friction * dt)
    if A == 0: f = 0
for each cell:
    out = sum of flow leaving through its four faces
    k   = min(1, d * L^2 / (out * dt))                       # limiter: never give away more than you hold
for each face:
    f  *= k of the cell the water is leaving
for each cell:
    d   = max(0, d + dt * (inflow - outflow) / L^2)

faceDepth(a, b) = max(0, max(H[a], H[b]) - max(b[a], b[b]))  if either cell is wet, else 0
```

The outer boundary is a wall: no flow through outer faces. A splash adds a volume as a Gaussian
mound of depth. Sources and sinks (pumps, drains, rain) add or remove depth directly.

Time step: `dt <= CFL * L / sqrt(2 * g * d_max)`. Use CFL 0.5 or lower.

## 2. What was measured

From `python3 spikes/water-ref/water_ref.py` (all pass; about 25 seconds):

| Check | Result |
|---|---|
| Volume is conserved | Relative drift 0.0 over 6,000 steps on a lake with islands and a large splash; depth never negative |
| Wave speed equals sqrt(g x depth) | 3.12 against 3.13 m/s at 1 m; 6.25 against 6.26 at 4 m; 12.50 against 12.53 at 16 m; 24.99 against 25.06 at 64 m (worst error 0.26%) |
| Stability by CFL number (energy growth over 3,000 steps, no friction) | 0.3: x1.06. 0.5: x1.09. 0.7: x1.13. 0.9: x1.17. 1.05: x1.21. 1.3: blows up |
| Waves grow as water shallows | Amplitude x2.03 from 40 m to 2.5 m of depth; Green's law says x2.00 |
| Dam break onto a dry bed | No negative depth; after 10 s the front has moved 56 m where an ideal frictionless front would have moved 140 m |
| Run-up against splash volume (20 m lake, 4 m cells, beach slope about 0.29) | 2e4 m^3: 2.2 m. 8e4: 6.8 m. 3.2e5: 19.7 m. 1.28e6: 44.2 m. 5.12e6: 65.2 m. Run-up grows like volume^0.63 |

From `python3 spikes/water-ref/focus.py` (same lake; a measurement, about a minute and a half):

| Splash | Setup | Run-up | Against baseline |
|---|---|---|---|
| 8e4 m^3 | one splash | 6.8 m | x1.00 |
| | parabolic reflector behind the splash | 9.2 m | x1.34 |
| | funnel narrowing to the shore | 8.0 m | x1.17 |
| | reflector and funnel | 16.2 m | x2.37 |
| | same volume as two half splashes, second timed for the wave returning from the rear wall | 6.8 m | x1.00 |
| | twice the volume in one splash | 10.3 m | x1.51 |
| 3.2e5 m^3 | one splash | 17.3 m | x1.00 |
| | reflector | 25.5 m | x1.47 |
| | funnel | 27.8 m | x1.61 |
| | reflector and funnel | 39.5 m | x2.28 |
| | two half splashes, timed | 15.0 m | x0.87 |
| | twice the volume in one splash | 30.2 m | x1.74 |

What these say:

- **Shaping the water beats adding more of it.** Reflector plus funnel gives x2.3 to x2.4 at equal
  volume. With run-up growing like volume^0.63, matching that by volume alone would take about 3.7
  times as much water. This is what Big Wave's skill layer rests on.
- **Splitting one splash into two timed halves does not help** in this open lake, and four drops
  timed to a closed basin's sloshing do about half as well as the same four at once (section 8).
- **Run-up depends on the time step at the 10% level.** The 3.2e5 m^3 baseline is 19.7 m with
  `dt` recomputed every step at CFL 0.45 (`water_ref.py`) and 17.3 m with a fixed, smaller step
  (`focus.py`, which also runs longer; that could only raise its number). So: **fix `dt` per
  stage, and use the same `dt` in tuning sweeps as in the game.** Never compare numbers produced
  with different steps.

## 3. Scale

Apart from friction the equations have no built-in length. If every length is multiplied by s,
the same solution holds with volumes multiplied by s^3 and times by sqrt(s), provided friction is
multiplied by 1/sqrt(s). (This follows from the equations; it has not been checked numerically.
A test for it is listed in section 7.) So a pond and a sea are the same simulation with a
different cell size, and a tuning table made at one scale transfers to another.

## 4. On the GPU

`spikes/water-gpu/index.html` is a working WebGL2 version, checked against the reference by
`spikes/water-gpu/check.cjs` (depth sum 726.650259 against 726.650273; five probe cells agree to
about five decimal places; tolerance 2e-3).

- Needs WebGL2 and `EXT_color_buffer_float`.
- State is one RGBA32F texture: R depth, G flow through the +x face, B flow through the +y face,
  A the limiter k. Terrain is the red channel of a second float texture. Nearest filtering;
  shaders read with `texelFetch` and integer cell coordinates.
- A step is three full-screen passes that ping-pong between two state textures:
  1. `FLUX`: accelerate this cell's two faces (zero on the outer boundary and on dry faces).
  2. `LIMIT`: compute k for each cell from its outgoing flow.
  3. `MOVE`: scale each face by the k of its donor cell, then update depth.
- Scenes are built in 64-bit floats on the CPU, as the reference does, then uploaded as 32-bit.

Port these shaders; do not redesign them. The package may use three.js render targets or raw
WebGL on the renderer's context, whichever keeps the three passes identical.

## 5. The package: `@short/water`

As built for C1 (15 December 2026). Everything the first draft of this section listed is here with
the same name and meaning; what was added or made precise is marked *(added)*.

**Units.** Every position and radius is in **cells**, fractional allowed: x runs along `nx`, y along
`ny`, and cell `(i, j)` has its centre at `(i, j)`. Heights and depths are metres, volumes m^3,
rates m^3/s, times seconds. Region bounds are inclusive cells. Arrays are row-major, index
`y * nx + x`, length `nx * ny`. *(added: the first draft did not say)*

```ts
// water/src/ref.ts: a line-for-line TypeScript twin of water_ref.py on Float64Array. Runs in Node.
export class WaterRef {
  constructor(opts: { nx: number; ny: number; cell: number; bed: Float64Array; depth: Float64Array; friction?: number; g?: number;
                      wetDepth?: number });                    // (added) wet threshold for the high-water record; default 0.005 x cell
  step(dt: number): void;
  splash(cx: number, cy: number, volume: number, radius: number): void;
  maxDt(cfl?: number): number;
  volume(): number;
  readonly bed: Float64Array; readonly depth: Float64Array;
  readonly fx: Float64Array; readonly fy: Float64Array;        // nx * ny each; the last column of fx and the last row of fy are the wall, always 0
  // (added) the same extras as WaterSim, so sweeps and Low Tide's tuning can run in Node:
  fillToLevel(level: number): void;
  setSource(id: string, cx: number, cy: number, radius: number, rate: number): void;
  clearSource(id: string): void;
  editBed(shape: BedShape, deltaMetres: number): void;
  readonly highWater: Float64Array;                            // highest wet bed per cell since reset; -Infinity where never wet
  resetHighWater(): void;
  highestWetBed(region?: Region): number;
  t: number; steps: number;                                    // simulated seconds and steps so far
}

// water/src/gpu.ts: the same step on the GPU.
export interface WaterOptions {
  nx: number; ny: number; cell: number; dt: number; friction?: number; g?: number;
  wetDepth?: number;      // (added) as WaterRef; the high-water record, the score and the drawn shoreline all use it
  guardDepth?: number;    // (added) the depth dt was sized for; turns on the guard in "Design rules" below
}
export type BedShape = { kind: 'disc' | 'segment'; x0: number; y0: number; x1?: number; y1?: number; radius: number };
export type Region = { x0: number; y0: number; x1: number; y1: number };
export class WaterSim {
  constructor(renderer: THREE.WebGLRenderer, opts: WaterOptions);
  static supported(renderer: THREE.WebGLRenderer): boolean;    // WebGL2 and float render targets
  setBed(heights: ArrayLike<number>): void;                    // (widened from Float32Array)
  getBed(): Float32Array;                                      // (added) a copy of the bed as the sim holds it
  setDepth(depth: ArrayLike<number>): void;                    // (widened) also stops all flow
  fillToLevel(level: number): void;                            // depth = max(0, level - bed); also stops all flow
  splash(cx: number, cy: number, volume: number, radius: number): void;
  /** Add (or with a negative rate, remove) water in a disc, in m^3/s, until cleared. Pumps, drains, rain. */
  setSource(id: string, cx: number, cy: number, radius: number, rate: number): void;
  clearSource(id: string): void;
  /** Raise or lower the bed inside a shape. Reflector walls, dredging, digging. */
  editBed(shape: BedShape, deltaMetres: number): void;
  /** Run whole steps of the fixed dt. */
  step(count?: number): void;
  readonly steps: number;
  readonly substeps: number;                                   // (added) 1, or 2 after the depth guard tripped
  readonly stateTexture: THREE.Texture;                        // R depth, G fx, B fy, A k. Ping-pong: a different object after every step, read it at draw time
  readonly bedTexture: THREE.Texture;                          // R32F
  /** Highest bed height that has been wet since the last reset, per cell (R; -1e30 where never wet). Drawn as the wet-sand line; also the score. Ping-pong like stateTexture. */
  readonly highWaterTexture: THREE.Texture;
  resetHighWater(): void;
  /** Depth at chosen cells. Asynchronous: the answer describes the state when it was called, and arrives a frame or two later. */
  probe(cells: [number, number][]): Promise<Float32Array>;
  probeAll(cells: [number, number][]): Promise<Float32Array>;  // (added) depth, fx, fy and bed per cell
  /** Totals reduced on the GPU and read back as one pixel. */
  stats(region?: Region): Promise<{ volume: number; maxDepth: number; highestWetBed: number }>;   // highestWetBed is -Infinity if nothing was wet
  // (added) tests and tools only; each stalls the GPU, never call them during play:
  statsNow(region?: Region): { volume: number; maxDepth: number; highestWetBed: number };
  readState(): Float32Array;                                   // RGBA per cell
  readHighWater(): Float32Array;
  dispose(): void;
}

// water/src/render.ts: materials that draw from the state textures. Meshes are in metres: cell (i, j) at world (i * cell, height, j * cell), y up.
export function createWaterSurface(sim: WaterSim, opts?: { color?: number; foam?: boolean;
  shallowColor?: number; depthScale?: number; normalScale?: number; sky?: { horizon?: number; zenith?: number; sun?: THREE.Vector3 } }): THREE.Mesh;   // (added options)
export function createTerrain(sim: WaterSim, opts?: { palette?: number[]; showHighWater?: boolean;
  rock?: number; range?: [number, number]; wetDarkness?: number; sky?: { horizon?: number; zenith?: number; sun?: THREE.Vector3 };
  marks?: TerrainMark[] }): THREE.Mesh;
// (added in C2) contour lines drawn on the terrain at a bed height, up to 4, optionally only inside a region (cells):
export interface TerrainMark { height: number; color: number; region?: Region }
export function setTerrainMarks(terrain: THREE.Mesh, marks: TerrainMark[]): void;   // Big Wave's best-run line

// (added) water/src/shapes.ts, shared by both solvers so that they touch exactly the same cells:
export function cellsInShape(nx: number, ny: number, shape: BedShape): number[];  // cells whose centre is within radius; never empty inside the grid
export function sourceField(nx: number, ny: number, cell: number, sources: Iterable<Source>): Float64Array;  // m/s per cell
export function splashWeights(nx: number, ny: number, cx: number, cy: number, radius: number): { w: Float64Array; sum: number };
export function preciseSum(a: ArrayLike<number>): number;
```

How the extras behave, in both solvers:

- **Sources** are applied after the depth update of each step: `d = max(0, d + dt * rate / (cells x L^2))`
  over the disc's cells (`cellsInShape` with the disc). A drain cannot take water that is not
  there; a source adds `rate x time` exactly (measured: 299.996 of 300 m^3 on the GPU).
- **`editBed`** moves the bed by `deltaMetres` in every covered cell, hard-edged, and leaves the
  depth alone, so the water volume does not change (the surface moves with the bed and then flows).
  The earth moved is `deltaMetres x cellsInShape(...).length x L^2`; use that for dredge budgets.
- **High water** is recorded after every step, every splash and every fill: a cell is wet when its
  depth exceeds `wetDepth`.

Design rules:

- **Fixed `dt`, chosen at set-up** for CFL 0.5 at the deepest water the stage can reach, the
  splash mound included. A big splash on a shallow lake is a tall column: 3.2e5 m^3 at radius 5
  cells of 4 m is about 127 m high at its peak. Size `dt` for that, or the first frames run far
  above the stable limit.
- **A guard, not a promise.** Every half second of play, read `maxDepth`. If it exceeds what `dt`
  was sized for, run two half steps per step from then on and log it. Focusing can pile water
  higher than planned. Built in: pass `guardDepth` in `WaterOptions`.
- **Readbacks are asynchronous and small.** Use `readRenderTargetPixelsAsync` (present in three.js
  0.187.0). Never read the whole state texture during play. Gameplay that needs a number (run-up,
  how much water is left, whether a flag is wet) gets it from `stats` or `probe` and tolerates a
  frame or two of delay.
- **Scores need slack.** 32-bit results differ slightly between GPUs. Compare run-up to thresholds
  with a small margin, round what the player sees, and do not build a competitive leaderboard on
  raw GPU numbers.
- **The CPU twin is for tests and tuning.** Balance sweeps run `WaterRef` in Node with the stage's
  real grid and `dt`. It is too slow for play at full resolution and is never used there.

## 6. Drawing it

Kept simple so that one person without an art background can make it look good.

- Water: a grid mesh displaced by `b + d`, normals from neighbouring cells, a flat colour with a
  Fresnel term and a sky gradient, foam where the surface is steep or the water is thin and fast.
  Discard fragments where depth is under a few millimetres.
- Terrain: a grid mesh from `b`, coloured by height and slope from a small palette, darkened where
  `highWaterTexture` says the water has been. That dark band is the run-up, visible on the beach,
  and Big Wave's scoring line should sit exactly on it.
- No transparency sorting, no refraction, no particles in the first version.

## 7. Tests the package must pass (milestone C1)

1. `WaterRef` reproduces `spikes/water-ref/water_ref.json` scene `islands32` (depth sum, depth
   max, five probes) to a relative 1e-9.
2. `WaterRef` conserves volume to 1e-12 relative over 2,000 steps on a scene with dry land.
3. `WaterSim` matches `WaterRef` on `islands32` and on two further scenes you add (a dam break and
   a sloped beach) within 2e-3, in a headless smoke test.
4. `splash` adds exactly the stated volume; `setSource` adds `rate x time` within 1%;
   `editBed` changes volume by nothing.
5. `stats().highestWetBed` agrees with a CPU scan of a full readback (test only) within one cell's
   height step.
6. Scale: the same scene at twice the cell size, with volumes x8, time x sqrt(2) and friction
   x1/sqrt(2), gives depths x2 within 1%. (This checks section 3.)
7. A page at `water/demo/` where clicking drops a splash on a pond with an island, with a smoke
   test and screenshot. This is also what the owner looks at.

**C1 is done when** those pass inside `npm run check`, the demo page runs, and the report states
the largest grid tried and the step time measured under software rendering (labelled as such).

**Where they live (C1, 15 December 2026).** Tests 1, 2, 4 (CPU) and 6 are `water/test/ref.test.ts`
(Vitest). Tests 3, 4 (GPU), 5 and 7 are `water/test/smoke.cjs`, which drives `water/demo/check.html`
and `water/demo/index.html` in headless Chromium; the two extra scenes are `damBreak` and `beach` in
`water/src/scenes.ts`. Results on the first run: islands32 matches the reference to 1e-9 on the
CPU; on the GPU every cell of all three scenes is within 1.4e-5 m of the CPU twin (tolerance 2e-3).
The scale test holds to rounding, as the algebra says it must (the discrete scheme is exactly
scale-invariant, not only the equations). Largest grid tried: 512 x 512, 8.5 ms per step under
software rendering (SwiftShader in a container, not a performance number); 256 x 256, 2.3 ms.

## 8. Known limits and open items

- **Dry fronts are slow.** With no momentum carried by the flow, a surge over dry ground moves at
  well under half the ideal speed (56 m against 140 m in the dam-break check). Run-up is therefore
  lower than nature's, consistently. Fine for a game; do not describe it as accurate.
- **No breaking waves, no spray, no overturning.** The surface is a height per cell.
- **Resonance does not pay (measured 15 December 2026).** Four drops timed to a closed basin's
  sloshing period, at any spacing from 0.25 to 2 periods or on a crest, reach only 0.39 to 0.51 of
  the run-up of the same four at once (`focus.py resonance`, `spikes/water-ref/FOCUS-REPORT.md`).
  Big Wave cut the mechanic.
- **Real speed is unknown.** Nothing here has run on a GPU. Three passes over a 512 x 512 texture
  should be trivial for any GPU from the last decade, but that is an expectation, not a
  measurement; the owner's hardware check settles it. Aim for 512 x 512 with up to 4 steps per
  frame at 60 fps on integrated graphics, and keep a 256 x 256 fallback behind `renderScale`.
- **Phones.** Many phone GPUs cannot render to 32-bit float textures (from memory; test on
  devices). A mobile port would need a half-float version that stores the surface as a small
  deviation from a reference level. Not needed for Steam.
- **The solver's time-step sensitivity** (section 2) means tuning tables are only valid for the
  `dt` they were made with.
