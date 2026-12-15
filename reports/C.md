# Session C: water core and Big Wave

## C1: the `@short/water` package (15 December 2026)

**Status: merged to main** (see the line at the end of this section for the merge).
Session I can build on it now: `import { WaterSim, WaterRef, createTerrain, createWaterSurface } from '@short/water'`.

What works:

- `WaterRef` (`water/src/ref.ts`): the CPU twin of `spikes/water-ref/water_ref.py`, operation for
  operation, on Float64Array. Runs in Node (Vitest) and in the browser.
- `WaterSim` (`water/src/gpu.ts`): the same step on WebGL2 through three.js render targets. The
  three solver passes are the spike's shaders unchanged. Also: splash, fill, set depth, sources and
  drains (`setSource`), bed edits (`editBed`), the high-water record, `stats` (GPU reduction, one
  pixel read back asynchronously), `probe`, and the depth guard (`guardDepth`).
- `createTerrain` and `createWaterSurface` (`water/src/render.ts`): grid meshes drawn straight
  from the sim's textures. Terrain in flat colour bands, darkened where the water has been (the
  wet-sand line); water with Fresnel, a sky gradient, a sun glint and foam where the surface is
  steep or the flow is faster than its own wave speed.
- `water/demo/`: a pond with an island; click or tap the water to drop a splash.
  `npm run dev -w water` opens it.

**API: one change of note for Session I.** `docs/water-core.md` section 5 now states the units,
which the first draft did not: every position and radius (`splash`, `setSource`, `editBed`,
`probe`, regions) is in **cells**, fractional allowed; heights metres, rates m^3/s. Everything in
the first draft is present with the same names. Additions are marked "(added)" there: `wetDepth`
and `guardDepth` options, `getBed`, `probeAll`, `substeps`, test-only `statsNow`, `readState`,
`readHighWater`, and on `WaterRef` the same sources, bed edits and high-water record so tuning
sweeps run in Node. Two signatures were widened (`setBed` and `setDepth` take any numeric array).
`stateTexture` and `highWaterTexture` are getters that return a different texture after each step
(ping-pong); read them when you draw.

What I verified, and how:

| Test (docs/water-core.md section 7) | Where | Result |
|---|---|---|
| 1. `WaterRef` reproduces islands32 to 1e-9 | `water/test/ref.test.ts` | passes (one probe is a 1e-39 denormal; compared absolutely) |
| 2. Volume conserved to 1e-12 over 2,000 steps with dry land | same | passes |
| 3. `WaterSim` matches `WaterRef` within 2e-3 on islands32, a dam break, a sloped beach | `water/test/smoke.cjs` | every cell within 1.4e-5 m; checked both with the CPU's splash uploaded and with the GPU's own splash |
| 4. splash volume exact, `setSource` within 1%, `editBed` changes volume by nothing | both | splash 1234.500 of 1234.5 m^3 on the GPU; source 299.996 of 300.000 m^3; edit: volume identical, and both solvers edit the same cells |
| 5. `stats().highestWetBed` against a CPU scan of full readbacks | smoke | equal (6.876 m both), and equal to `WaterRef`'s own record |
| 6. Scale: x2 cells, x8 volume, x sqrt(2) time, x 1/sqrt(2) friction gives x2 depths | Vitest | passes to rounding; the discrete scheme is exactly scale-invariant |
| 7. Demo page: click drops a splash, smoke test, screenshot | smoke | passes; screenshot `water/out/smoke.png` looked at: pond, island, wet line, foam |

Also checked: `stats(region)` and `probe` against full readbacks, the depth guard switching to
half steps, a drain on dry ground leaving no negative depth.

Largest grid tried: **512 x 512, 8.5 ms per step; 256 x 256, 2.3 ms per step. Both under software
rendering (SwiftShader in a cloud container): not performance numbers.** Real GPU speed is unknown
until the owner's hardware check.

What only a person can check: frame rate on real hardware (target 512 x 512 at up to 4 steps a
frame at 60 fps), whether the water looks good in motion, the demo by touch on a phone (many phone
GPUs lack float render targets; `WaterSim.supported` returns false and the demo says so).

C1 merged to main on 15 December 2026 as `6d45746` (pull request #5), with `npm run check` and CI
green. Session I can start.
