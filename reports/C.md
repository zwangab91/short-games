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

## C2: the pond, playable (15 December 2026)

**Status: in pull request; see the line at the end of this section for the merge.**

Play it: double-click `demos/big-wave.html` (one file, no server, no network), or
`npm run dev -w games/big-wave`. `?fresh=1` ignores the saved game.

What works:

- A pond (16 m x 11.2 m, 160 x 112 cells of 10 cm) with banks, a beach, a cove narrowing into the
  beach, an island, two flags and the finish post. The camera shows the whole pond from above the
  drop point's corner.
- A run: choose where it lands (once Aim is bought: click the water, or move the marker with the
  stick), drop, watch, score. The stone falls for half a second, the splash is a mound of its
  volume, the solver runs 8 simulated seconds (1,333 steps), and playback speeds up by itself while
  the wave crosses the pond and for the tail. Skip plays the rest at about 160 steps a frame, so a
  skipped run scores exactly what a watched one does. The live run-up climbs at the top of the
  screen while the wave is on the beach.
- Run-up is the highest wet bed on the target shore, read from the solver's high-water texture
  (the same texture that darkens the wet sand). A white line on the beach marks the best so far.
  Flags turn gold the first time they are wetted and pay a bonus; the post finishes the pond.
- Shop: Mass (3 levels: pebble, cobble, stone, boulder), Impact (2), Aim (1). Every level changes
  a solver input, nothing multiplies the score.
- Saves through the kit (`createSave`, version 1): spray, levels, best, flags, runs, the aim point.
  The water is never saved; a reload never re-rolls anything (there is no randomness in play).
- Keyboard, mouse and gamepad, through the kit's input. Prompts follow the last device used.
- The kit's pause and settings menu (Escape, the pad's Start, the round button, the Steam overlay,
  hiding the page). While it is open the wave stops; the render-scale setting applies.
  Sound is synthesized in code (a plop scaled to the stone, a bell for a flag, a tick for a
  purchase): no audio files.
- 52 player-facing strings, all `ai-draft`.

**Numbers come from scripts.** `npm run spike -w games/big-wave` runs the sweep
(`spikes/water-big-wave/sweep.mjs`: `WaterRef`, the CPU twin of the reference solver, on the
pond's real grid and dt, for every Mass and Impact level, from the fixed point and from 48 aim
points; about 6.5 minutes) and then the economy script, which writes
`games/big-wave/content/tuning/pond.json` and `spikes/water-big-wave/REPORT.md`.
`test/economy.test.ts` recomputes the economy from the physics table and fails if they differ.
The spec's starting formula (reward power 1.5, cost growth x1.6) let a player finish in 5 runs,
because each Mass level roughly doubles the run-up; the search now also picks the power (1) and
the growth (x3.5). Costs: Mass 20, 70, 245; Impact 120, 420; Aim 600. Flag bonuses 80 and 160.

What I verified, and how:

| Check | Where | Result |
|---|---|---|
| Buying, flags (with the half-step margin), the finish, save and load | `test/progress.test.ts` | passes |
| Each level gives the solver input the shop says; dt stable (CFL 0.5) for the biggest, tightest splash | `test/setup.test.ts` | passes |
| The run state machine: fall, exact solver step count, speed schedule, skip, aim | `test/run.test.ts` | passes |
| Economy equals the script's output; scripted buyer meets the targets; Aim needed for the post | `test/economy.test.ts` | passes |
| One run from the keyboard, one from the mouse with Skip, one from a simulated gamepad, the shop, a reload | `test/smoke.cjs` | all pass; Skip gives the identical run-up |
| Escape mid-wave opens the kit's menu and freezes the solver; Escape resumes | smoke | passes; screenshot `out/pause.png` |
| GPU run-up against the CPU sweep, every run of a full playthrough | smoke | 13 of 13 identical (difference 0.0000 m) |
| A scripted player finishes the pond | smoke | finished on run 13, the same run as the CPU design |
| The demo file from file://, real frame loop, no test hooks | by hand, headless | played a run to the score card; no network requests |
| `npm run check` | whole repo | passes |

The scripted player (buys what the sweep's buyer bought, aims at the designer's reference point
once it owns Aim):

| Run | Mass, Impact, Aim | Run-up (GPU = CPU) | Earned | Bought after it |
|---|---|---|---|---|
| 1 | 0, 0, 0 | 3.9 cm | 20 | Mass 1 (20) |
| 2 | 1, 0, 0 | 7.4 cm | 37 | |
| 3 | 1, 0, 0 | 7.4 cm | 37 | Mass 2 (70) |
| 4 | 2, 0, 0 | 14.0 cm | 150 (first flag) | |
| 5 to 6 | 2, 0, 0 | 14.0 cm | 70 each | Mass 3 (245) after 6 |
| 7 | 3, 0, 0 | 27.6 cm | 298 (second flag) | Impact 1 (120) |
| 8 to 10 | 3, 1, 0 | 31.9 cm | 160 each | Aim (600) after 10 |
| 11 to 12 | 3, 1, 1 | 51.3 cm | 257 each | Impact 2 (420) after 12 |
| 13 | 3, 2, 1 | 53.0 cm | 265, and the post | done |

**Seconds per run:** 6.0 seconds of game time from the drop to the score card at the normal
playback schedule (0.5 s falling, 5.5 s of wave), plus however long the player spends aiming and
in the shop. Thirteen runs is about 1.3 minutes of watching, so the pond takes roughly 3 to 6
minutes, not the spec's 10. That is owner question 3 in `docs/questions/C.md`. These are game
seconds, not headless frame times.

Screenshots, looked at: `games/big-wave/out/aim.png` (start), `wave.png` (the pebble's ring
crossing the pond), `card.png` (score card, best line on the beach), `shop.png`, `pause.png`, `smoke.png`
(pond done after the boulder), `post.png` (close on the head of the cove: the post's band and the
flag gold, the best line, the wet sand). Changes made after looking: the camera pulled back so the drop
point and the beach are both in frame; the water's shading slopes steepened x4 (`normalScale`;
heights and the shoreline stay true) because a pebble's ripple was invisible; the score card
moved off the beach to the empty corner.

What only a person can check (gate G1):

- **Whether you want one more run.** The question the slice exists to answer.
- Frame rate on real hardware. The pond needs about 3 solver steps a frame at normal speed and 8 at
  x3 on a 160 x 112 grid, far below what C1 ran headless, but no real GPU has run it.
- The sounds: synthesized, never heard by me.
- A real gamepad and the Steam Deck: the wiring is tested with a simulated pad only.
- How the water looks in motion. Stills only here.

Not done in C2: touch play (desktop only for now, as the spec says; the menu's round button works
by touch, the pond does not yet).

Owner questions with the defaults taken: `docs/questions/C.md` (pond size, stone names, run length,
Skip).

C2 merged to main on 15 December 2026 as `3eb6b90` (pull request #13), with `npm run check` and CI
green. `demos/big-wave.html` on main is the pond.

## C3: economy, lake, fjord (started 15 December 2026)

**Status: C3 is done and merged to main** (16 December 2026, the last part as `8f06d4b`, pull
request #23): the sweep and tuning tables, the scripted buyer test, the Reflector and Funnel with
drawing and erasing, the lake and the fjord, and the resonance and dredging trials with their
verdicts (both cut). The demo, `demos/big-wave.html`, has all three stages and wall drawing. The
sections below are in the order the work landed. C4 (sea, mountain, ending, sandbox, sound, the
demo cut, reels) was not on tonight's list and has not started.

Done so far:

- **The sweep tool, tuning tables and the scripted buyer test** came with C2 for the pond
  (`spikes/water-big-wave/`, `test/economy.test.ts`); the lake and fjord reuse them.
- **The resonance trial, with its verdict: cut.** `python3 spikes/water-ref/focus.py resonance`
  (2.5 minutes) drops four stones into a closed channel and a closed pond, timed to the basin's
  measured sloshing period (64 to 69 s, within 13% of 2L/sqrt(gh)) at eight spacings and on a crest,
  against the same four at once. Timed drops reach 0.39 to 0.51 of the run-up of four at once, at
  every spacing, in both basins, at both sizes; the spec's bar was x1.5. Following the spec's own
  rule, the "second and third stones" family is replaced with a second reflector tier
  (`docs/games/02-big-wave.md`, section 5). Table and method: `spikes/water-ref/FOCUS-REPORT.md`.
  `HANDOFF.md` still lists the resonance idea as unverified; that line is not mine to edit.
- **Aim comes earlier in the pond.** The question C2 puts to you is whether Aim changes how you
  think, and with C2's tuning the scripted buyer bought it after run 10 of 13, leaving three runs to
  find out. Two pacing targets were added (Aim by run 7; at least five runs played with it before
  the post) and the script re-chose the costs: Mass 20, 70, 245; Impact 180, 630; Aim 260. The
  scripted buyer now buys Aim after run 7 and finishes on run 12; the smoke test's GPU playthrough
  matches it run for run (all 12 run-ups identical to the CPU sweep). `demos/big-wave.html` is
  rewritten with this tuning.

- **The lake (stage 2) is playable, after the pond.** Finishing the pond opens it ("On to the
  lake" on the done card, or a travel button between runs; the pond stays open from the lake).
  160 x 160 cells of 3 m, 20 m deep, five falls from a 4,000 m^3 rockfall to a 64,000 m^3
  hillside, Aim owned from the start, flags at 3.1 m and 6.0 m, the boathouse at 10.4 m.
  New idea: **the Reflector**, a parabolic wall that stands behind the drop point and follows the
  aim marker, three levels. A buoy line keeps drops 42 m off the beach, because without it the
  best drop is the foot of the beach, where the reflector changes nothing (measured; owner
  question 8). Owner questions 6 to 9 in `docs/questions/C.md` cover the lake's size and finish
  height (10.4 m, not 15 m), the helper in place of wall drawing, the buoy line, and separate spray
  per stage; each has a default and the game uses it.
- **Its numbers come from the sweep, like the pond's.** `spikes/water-big-wave/sweep.mjs lake`
  (now parallel: 4 workers, 344 s; it reproduces the pond's table byte for byte) runs WaterRef on
  the lake's grid for every fall, impact and reflector level from 28 aim points; `economy.mjs lake`
  chose the costs (Mass 20, 70, 245, 860; Impact 120, 420; Reflector 40, 140, 490) against the
  lake's targets. Best run-up with everything but the reflector: 9.3 m, and the boathouse stays dry
  from every aim point; with it: x1.05, x1.12, x1.29 by level, 12.0 m at most.
- **Save version 2:** one record per stage. A version 1 save (the pond alone) migrates; tested.

Checks run for the lake (15 December 2026, in this container):

| Check | Result |
|---|---|
| `npx vitest run games/big-wave` | 37 tests pass, both stages: economy equals the script's, buyer meets the targets, no dead ends, the reflector is needed, setup per stage, save migration |
| `npm run smoke -w games/big-wave` | 45 checks pass; screenshots below looked at |
| GPU against the CPU sweep | Every run-up identical, all 12 pond runs and all 14 lake runs |
| Scripted player on the GPU | Finishes the pond on run 12 and the lake on run 14, the runs the CPU buyer finished on |
| Game time per lake run at the normal playback speed | 23.3 s (5.1 min of watching for the lake, plus aiming and shopping) |

The lake as the scripted player went (GPU run-up = CPU sweep on every row):

| Run | Mass | Impact | Reflector | Run-up (m) | Spray earned |
|---|---|---|---|---|---|
| 1 | 0 | 0 | 0 | 0.48 | 20 |
| 2 to 3 | 1 | 0 | 0 | 1.04 | 43 |
| 4 to 6 | 2 | 0 | 0 | 2.13 | 87 |
| 7 | 3 | 0 | 0 | 3.99 | 203 (flag 1) |
| 8 | 3 | 1 | 1 | 5.29 | 216 |
| 9 to 11 | 3 | 1 | 2 | 6.05 | 247 |
| 12 to 13 | 4 | 1 | 2 | 8.97 | 446 (flag 2), 366 |
| 14 | 4 | 1 | 3 | 11.18 | 456 (the boathouse) |

Screenshots in `games/big-wave/out/` (made by the smoke test, not committed): `smoke.png` (the
pond's done card with "On to the lake"), `lake-aim.png`, `lake-shop.png`, `lake-wave.png`,
`lake-reflector.png` (walls behind the drop), `lake-done.png`.

What a person still has to check: whether the lake's waves read at the size they are on a real
screen (the shading is steepened for small falls, display only); the lake's length (about 14 runs,
5 minutes of watching against the spec's 25 minutes; owner question 3 applies); real GPU speed on a
160 x 160 grid at dt 40 ms.

The lake merged to main on 16 December 2026 as `208cb48` (pull request #20), with `npm run check`
and CI green; `demos/big-wave.html` on main has the pond and the lake.

### C3 continued: the fjord (16 December 2026)

- **The fjord (stage 3) is playable, after the lake.** Finishing the lake opens it ("On to the
  fjord" on the done card, or the travel button). 256 x 96 cells of 20 m (5.1 km by 1.9 km),
  150 m deep, between 600 m mountain walls, with a delta and a valley at its head that rises to the
  trees. Five falls from a 2 million m^3 rockslide to "the whole ridge" at 32 million m^3; Aim
  owned from the start; drops west of a buoy line 1 km off the delta. Flags at 60.0 m and
  103.6 m; the finish is the tree line at 145.7 m.
- **New idea: the Funnel.** Two walls 200 m high at the head of the fjord, converging from a mouth
  on the water to a throat at the shoreline and running on up the valley as a channel; three
  levels, each with a wider mouth further out. Without it the best run-up anywhere is 124.3 m and
  the trees stay dry; with it, x1.24, x1.44, x1.55 by level at full Mass and Impact, up to 191.5 m
  with the reflector. The Reflector is sold again on the fjord (40, 140, 490).
- **Its numbers come from the sweep.** `sweep.mjs fjord` (240 set-ups: 5 falls x 3 impacts x 4
  reflector levels x 4 funnel levels, from 15 aim points; 17 minutes on 4 workers) and
  `economy.mjs fjord`: Mass 20, 70, 245, 860; Impact 180, 630; Reflector 40, 140, 490; Funnel
  260, 910, 3185. The buyer buys the Funnel after run 8 and finishes on run 15 (targets: 14 to 22
  runs, Funnel by run 9, five runs with it).
- **The camera follows the wave.** The fjord is too long for one camera to show both the drop and
  the head, so while a run plays the camera glides from behind the drop to above the head and back
  for the next aim (display only, owner question 13). The best-run line is drawn across the valley
  floor; the HUD's text sits on a light panel so it reads over rock.
- **Save version 3:** the Funnel family in every stage's record. Version 2 saves (pond and lake)
  migrate; tested.

Two things the first fjord sweep got wrong, found before anything merged:

1. Funnel walls 60 m high were overtopped by the biggest falls and changed the run-up by -10% to
   +10%; my exploration script had counted water piled against the walls as run-up and showed
   x1.2 to x1.5. The walls are now 200 m and the script skips wall cells.
2. The scored region spanned the whole valley, so splash up its steep sides read as 172 m while
   the 145.7 m finish stayed dry. The run-up now counts on a strip 100 m wide up the valley's axis,
   where the flags and the trees are (owner question 11); the funnel's walls run either side of it,
   never on it (a test holds that).

Owner questions 10 to 13 in `docs/questions/C.md`: the fjord's size (256 x 96, not 384 x 192),
its finish (145.7 m, scored along the axis), the funnel as a fixed helper rather than drawn, and
the follow camera. Each has a default and the game uses it.

Checks run for the fjord (16 December 2026, in this container):

| Check | Result |
|---|---|
| `npx vitest run games/big-wave` | 52 tests pass, three stages: economy equals the script's, buyer meets the targets, no dead ends, the funnel is needed (with every lower reflector level too), funnel walls mirrored and never on the scored strip, game and sweep build the walled bed the same way, version 2 to 3 save migration, the fjord's unlock |
| `npm run smoke -w games/big-wave` | 62 checks pass; screenshots below looked at |
| GPU against the CPU sweep | Every run-up identical on all 15 fjord runs (worst difference 0.0000 m), as on the pond and the lake |
| Scripted player on the GPU | Finishes the fjord on run 15, the run the CPU buyer finished on |
| Follow camera | Moves 3.7 km up the fjord while the wave crosses, and is back behind the drop 2 s after the score card |
| Game time per fjord run at the normal playback speed | 39.0 s (9.1 min of watching for the fjord, plus aiming and shopping), after speeding up the crossing |

The fjord as the scripted player went (GPU run-up = CPU sweep on every row):

| Run | Mass | Impact | Reflector | Funnel | Run-up (m) | Spray earned |
|---|---|---|---|---|---|---|
| 1 | 0 | 0 | 0 | 0 | 5.67 | 20 |
| 2 to 3 | 1 | 0 | 0 | 0 | 11.72 | 41 |
| 4 | 2 | 0 | 0 | 0 | 22.29 | 79 |
| 5 to 6 | 2 | 0 | 1 | 0 | 27.81 | 98 |
| 7 to 8 | 3 | 0 | 1 | 0 | 49.71 | 175 |
| 9 | 3 | 0 | 1 | 1 | 65.87 | 272 (flag 1) |
| 10 to 12 | 3 | 1 | 2 | 1 | 82.56 | 291 |
| 13 to 14 | 4 | 1 | 2 | 1 | 134.88 | 556 (flag 2), 476 |
| 15 | 4 | 2 | 2 | 1 | 162.61 | 574 (the trees) |

Screenshots in `games/big-wave/out/` (made by the smoke test, not committed): `lake-done.png` (the
lake's done card with "On to the fjord"), `fjord-aim.png`, `fjord-shop.png`, `fjord-wave.png` (the
follow camera at the head), `fjord-funnel.png` (the walls at the head), `fjord-done.png`.

What a person still has to check: real GPU speed on the fjord's 256 x 96 grid (1,625 solver steps a
run, about 24,600 cells, like the lake's); whether the follow camera's glide feels right at real
speed; whether the funnel's 200 m walls read as walls or as odd terrain (they are drawn as raised
bed, like the reflector); the fjord's length (15 runs, about 9 minutes of watching, against the
spec's 35 minutes; owner question 3 applies).

Not done in that pull request: wall drawing and erasing (below, in the next one); the dredge half
of "Funnel and dredge".

The fjord merged to main on 16 December 2026 as `d524c9a` (pull request #22), with `npm run check`
and CI (check and ownership) green; `demos/big-wave.html` on main has all three stages.

### C3 continued: drawing walls (16 December 2026)

- **Players draw their own Reflector and Funnel walls.** Between runs, the Walls button (W, or X
  on a pad) opens a panel with a row for each wall family owned on the stage: Draw, Helper, Clear,
  and how much wall is used of the budget. Drag with the mouse or a finger to lay a straight wall
  (a white ribbon shows what will stand, red past where the budget runs out); click or tap a wall
  to take it down. On a pad the stick moves a ring (up is away from the camera), A starts and ends
  a wall, B takes one down. Drawing the Funnel lifts the camera over the head of the fjord, where
  the whole funnel fits on screen.
- **The budget is the helper's length.** Each owned level buys exactly the wall its helper uses
  (lake Reflector 78, 153, 234 m; fjord Reflector 540, 1060, 1620 m; fjord Funnel 2360, 3160,
  3960 m). Taking a wall down gives its length back. A family stands on its drawn walls or on its
  helper, never both; Helper puts the helper back. Walls never stand on the scored strip, and every
  flag is inside that strip (a test holds both), so no wall scores by itself. Owner question 14.
- **Save version 4:** drawn walls per family in each stage's record; version 3 saves migrate with
  none drawn (helpers standing), and loads check every wall is inside the grid.
- **The tuning still uses the helpers.** The sweep and the scripted buyer are unchanged, and their
  tables did not move; a player's own walls can do better or worse than the helper.
- **The pad's stick now aims relative to the camera** (up is away from it), for the drop marker
  too: on the fjord, where the camera looks along the fjord, up used to move the marker sideways.
- **Dredging measured and cut.** `spikes/water-big-wave/dredge.mjs` deepened the fjord's
  foreshore by 40 or 80 m along the axis, beside it, or across (28 runs of the reference solver):
  run-up moved by x0.91 to x1.08, one valley cell either way, for up to 30.8 million m^3 of earth,
  against x1.24 to x1.55 for the Funnel's banks. Written up in `spikes/water-big-wave/DREDGE.md`
  and next to resonance in the spec. C3's list is now done.

Checks run for drawing (16 December 2026, in this container):

| Check | Result |
|---|---|
| `npx vitest run games/big-wave` | 63 tests pass: budgets equal the helpers, walls shortened to fit and never over budget, crossing walls pay once, never on the scored strip, every flag inside it, erasing frees the cells, drawn walls replace their family's helper only, saved walls checked, version 3 to 4 migration |
| `npm run smoke -w games/big-wave` | The earlier checks plus 15 for the wall tools on the finished fjord: W opens them, a mouse drag builds a Funnel wall with its preview, a click takes it down, pad A, stick, A builds one and B takes it down, a run plays with a drawn wall, a reload keeps it, Helper restores the helper |
| GPU against the CPU sweep | Still identical on every scripted run of all three stages (worst difference 0.0000 m); the scripted player finishes on the buyer's run (12, 14, 15) |
| `npm run check` | Passes: 320 unit tests in 31 files, content check, every build and every smoke test, in 1 min 55 s here (8 min 39 s before: the scripted play now steps the rules without drawing; game time per run is unchanged at 6.0, 23.3 and 39.0 s). PR #22's CI had taken 19.5 of its 20 minutes |
| `demos/big-wave.html` | Rebuilt (637 kB); opened from disk with no network requests; a reflector wall drawn on the lake in it |
| CI on the first push | The fjord's mid-wave screenshot outlasted Playwright's 30 s on CI's software GPU: about 940 queued solver steps had to finish first (PR #22's run took 23 s there). The smoke test now waits for the GPU with a blocking read before its three mid-wave screenshots |

Drawing merged to main on 16 December 2026 as `8f06d4b` (pull request #23), with `npm run check`
(1 min 56 s here) and CI (check in 5 min 22 s, and ownership) green; `demos/big-wave.html` on main
has wall drawing.

Screenshots (smoke test): `fjord-draw.png` (a wall being dragged, with the panel),
`fjord-drawn.png` (the wall standing, 380 m of 2360 m used), `fjord-walls.png`.

What a person still has to check: drawing with a real mouse, finger and pad (the smoke test drives
synthetic events); whether walls one cell thick are easy enough to hit with a click on the lake,
where a cell is 3 m; whether straight walls are enough or the owner wants the parabola assist back
as a snap (question 14).
