# 02. Big Wave

Codename `big-wave`. Owned by Session C, on top of `@short/water` (`docs/water-core.md`). Working
price $6.99. Target length 2 to 3 hours. "Big Wave" showed no exact title match in a Steam search
on 15 December 2026; that is not a clearance.

Numbers marked **measured** come from `spikes/water-ref/`. Everything about the economy is a
**starting proposal** until the sweep tool described in section 6 has produced the tables.

## 1. The game

You drop a pebble in a pond and watch the ripple climb the bank. The higher it climbs, the more
you earn. You buy a bigger stone. Then a way to aim. Then a wall to bounce the wave where you
want it. Five stages later you are dropping something very large into an ocean to send water over
a mountain range.

It is a short incremental game (A Game About Digging A Hole is the model for length, price and
arc) whose numbers are not a spreadsheet. The wave is a real shallow-water simulation, the score
is the dark line it leaves on the beach, and the best upgrades are ideas about waves, not
multipliers.

## 2. Why the design leans on shape, not size

Measured in the reference solver, on a 20 m deep lake with a sloping beach:

- Run-up grows like splash volume to the power 0.63, and the curve keeps flattening. Sixteen
  times the water gives 6.5 times the height at the small end (8e4 m^3: 6.8 m; 1.28e6 m^3:
  44.2 m) and 3.3 times at the large end (3.2e5 m^3: 19.7 m; 5.12e6 m^3: 65.2 m).
- A parabolic reflector behind the splash: x1.34 to x1.47 at the same volume.
- A funnel toward the shore: x1.17 to x1.61.
- Both together: x2.28 to x2.37. Matching that with volume alone would take about 3.7 times as
  much water.
- Doubling the volume: x1.51 to x1.74.
- Splitting one splash into two timed halves: no gain (x1.00, x0.87).

So a game that only sold bigger rocks would flatten out, which is also true of real tsunamis:
the tallest run-up on record, 524 m at Lituya Bay in 1958, came from a rockfall into a narrow
fjord, not from the largest wave source (from memory; check before it goes on a loading screen).
The upgrade tree sells tools. The physics pays.

## 3. One run

About 20 to 40 seconds.

1. **Aim.** Choose where the drop lands. Early on the spot is fixed; aiming is an upgrade.
2. **Drop.** The object falls. On impact the water gets a mound of the object's volume.
3. **Watch.** The simulation runs. Once the first wave has left the splash zone the game speeds
   up by itself; the player can skip to the result once the water has passed its peak on the
   target shore.
4. **Score.** Run-up is the highest point of the target shore that got wet, read from the
   solver's high-water texture, which is also what paints the beach dark. A marker shows the
   best so far. Flags planted at set heights pay a bonus the first time each is wetted.
5. **Shop.** Spend, or go again.

Between runs the water is reset to still. Terrain the player has built stays.

## 4. Stages

The same solver at five scales (see "Scale" in `docs/water-core.md`). Sizes are proposals.

| Stage | What falls | Cell | Grid | Still depth | Finish line |
|---|---|---|---|---|---|
| 1. Pond | pebble to paving slab | 0.05 m | 256 x 256 | 0.5 m | wet the post at 0.4 m |
| 2. Lake | boulder to bus | 2 m | 256 x 256 | 20 m | 15 m, over the boathouse |
| 3. Fjord | cliff face | 20 m | 384 x 192 | 150 m | 150 m, the tree line |
| 4. Sea | a calving ice shelf | 200 m | 512 x 256 | 1,000 m | 600 m, over the sea wall and the town |
| 5. The mountain | something from orbit | 500 m | 512 x 256 | 2,500 m | water on the far side of a 3,000 m ridge |

**The pond as built (C2).** 160 x 112 cells of 0.1 m (16 m x 11.2 m), dt 6 ms, still depth about
0.5 m at the drop, against the spec's 256 x 256 at 5 cm (the owner question is in
`docs/questions/C.md`). Banks on three sides, a beach rising 1.6 m over 6 m on the east, a cove
that narrows into the beach, and an island. Four stones: pebble, cobble, stone, boulder
(0.25, 0.5, 1 and 2 m^3 of splash). Flags at 9 cm and 19 cm on the beach, the post at 40 cm at
the head of the cove. The post cannot be reached from the fixed drop point even with every Mass
and Impact level: Aim is what finishes the pond. All of it is in
`games/big-wave/src/rules/stages.ts`.

**The lake as built (C3).** 160 x 160 cells of 3 m (477 m square), dt 40 ms, 20 m deep, runs of
44 simulated seconds, against the spec's 256 x 256 at 2 m (owner question 6). Banks on three
sides, a beach rising 45 m over 177 m on the east, a bay in its middle that narrows up the beach,
and an islet. Five falls: rockfall, cliff slab, crag, landslide, hillside (4,000 to 64,000 m^3 of
splash, x2 per level). Aim is owned from the start. Drops land west of a buoy line 42 m off the
foot of the beach (x = 86 cells): a click past it moves the marker to the line. Without the line
the best drop is the edge of the beach and the reflector adds nothing there (measured: 12 m
without it, 12 m with it, at full Mass and Impact); with it, the reflector is what finishes the
stage. Flags at 3.1 m and 6.0 m, the finish at 10.4 m: the boathouse at the head of the bay, not
the spec's 15 m (owner question 6). Its sill needs the second Reflector level with the biggest
fall: without the reflector the best run-up anywhere on the beach is 9.3 m and the boathouse
stays dry. All of it is in
`games/big-wave/src/rules/stages.ts`.

**The fjord as built (C3).** 256 x 96 cells of 20 m (5.1 km by 1.9 km), dt 80 ms, 150 m deep,
runs of 130 simulated seconds, against the spec's 384 x 192 (owner question 10). Mountain walls
600 m high on both sides and at the west end, a rock spur off the north wall, the fjord narrowing
toward its head, where a delta front climbs to a valley that rises 300 m over 1.1 km to the trees.
Five falls: rockslide, cliff collapse, buttress, mountainside, the whole ridge (2 to 32 million m^3
of splash, x2 per level). Aim is owned from the start; drops land west of a buoy line 1 km off the
delta (x = 150 cells). The run-up counts on a strip 100 m wide up the valley's axis, where the
flags and the trees are: splash up the valley's steep sides is not progress toward the finish
(owner question 11). Flags at 60.0 m and 103.6 m, the finish at 145.7 m where the tree line starts
(not the spec's 150 m). New idea: **the Funnel**. Without it the best run-up anywhere is 124.3 m
(the biggest fall, the cleanest entry and the third Reflector level) and the trees stay dry; with
it, up to 191.5 m. All of it is in `games/big-wave/src/rules/stages.ts`.

Each stage is a heightfield made by a seeded generator in code plus a few hand-set features (the
bank, an island, a narrowing). Stage 3 is where the funnel is taught, because a fjord is one.
Stage 5 ends the game: when the first cell beyond the ridge gets wet, the run plays out in full
and the credits follow. After that a sandbox opens with every tool and no costs.

## 5. The shop

Families, in the order they unlock.

| Family | What it changes in the simulation | Notes |
|---|---|---|
| **Mass** | Splash volume, about x2 per level, about 8 levels per stage | The obvious one; diminishing by design |
| **Impact** | A tighter, taller mound for the same volume (smaller radius, never under 2 cells) | More energy per litre |
| **Aim** | Free choice of the drop point; later a preview of where the wavefront goes | Distance to shore and the shape of the bed start to matter |
| **Reflector** | The player draws wall segments, up to a length budget; a helper snaps them to a parabola focused on the drop | Measured gain x1.3 to x1.5. As built (C3): a helper, and drawing (see "Drawing walls" below). Each level is a longer parabola (half-width 8, 13, 18 cells) with its focus on the drop point and its vertex 5 cells behind, opening toward the beach, 10 m above the water; it follows the aim marker (owner question 7). Best run-up at full Mass and Impact, from the buoy line: x1.05, x1.12, x1.29 by level |
| **Funnel and dredge** | The player raises banks or lowers the bed along a stroke, up to a volume-of-earth budget | Measured gain x1.2 to x1.6; x2.3 with a reflector. As built (C3, the fjord): a fixed helper, and drawing (see "Drawing walls" below). Dredging was measured and cut (below). Two walls 200 m high converge from a mouth on the water (18, 30, 42 cells across by level, 10, 22, 34 cells out) to a throat 6 cells wide at the shoreline, then run on up the valley past the finish as a channel. Best run-up at full Mass and Impact: x1.24, x1.44, x1.55 by level without the reflector, x1.36, x1.45, x1.54 with its third level. Walls 60 m high were overtopped by the biggest falls and changed the run-up by -10% to +10% |
| **Reflector, second tier** | A longer wall budget and a second parabola, replacing "second and third stones" | The resonance test failed (below) |
| **Comforts** | Faster fast-forward, slow motion, instant replay, a ghost line of the best run | No effect on the water |

Rules for the shop:

- No upgrade is a hidden multiplier on the score. Each changes an input to the solver or a tool
  the player can use. What the player sees on the beach is what the solver computed.
- Walls and dredging persist between runs and can be erased for a full refund, so experimenting
  is free.
- Every stage starts with the previous stage's ideas already owned and their sizes reset.

**Drawing walls (as built, C3).** Each owned level of the Reflector or the Funnel is a budget of
wall: exactly as many cells as that level's helper covers, shown as metres (cells times the cell
size). By level, the lake's Reflector is 78, 153 and 234 m; the fjord's Reflector 540, 1060 and
1620 m and its Funnel 2360, 3160 and 3960 m. Between runs the Walls button (W, or
X on a pad) opens a panel with a row per owned family: Draw, Helper, Clear. While a family is
being drawn, a drag with the mouse or a finger lays a straight wall one cell thick (the same line
the helpers are built from) with a ribbon showing what will stand; a wall longer than what is left
is shortened from the far end, in red past the point where the budget runs out. A click or tap on
a drawn wall takes it down and gives its length back. On a pad the stick moves a cursor (up is
away from the camera), A starts and ends a wall, B takes down the wall under the cursor. A family
with drawn walls stands on those in place of its helper (a drawn reflector no longer follows the
aim marker); Helper puts the helper back; Clear leaves the family with no wall and its whole
budget free. Walls never stand on the scored strip, and every flag is measured inside it, so water
on a wall top never counts. Drawing the Funnel moves the camera over the head of the fjord. The
tuning tables and the scripted buyer use the helpers: drawn walls are the player's own design and
can do better or worse.

**Resonance: tried and cut (15 December 2026).** The idea was to pump a basin by dropping stones
in rhythm with its sloshing. `spikes/water-ref/focus.py resonance` measured it in a closed channel
and a closed pond: four drops timed at every spacing from a quarter to two sloshing periods, and on
a crest at the drop point, reached 0.39 to 0.51 of the run-up of the same four dropped at once
(`spikes/water-ref/FOCUS-REPORT.md`). The rule set here was x1.5 or better to keep the family, so
it is replaced with a second reflector tier.

**Dredging: tried and cut (16 December 2026).** The other half of "Funnel and dredge" lowers the
bed along a stroke. `spikes/water-big-wave/dredge.mjs` measured it on the fjord before anyone built
it: the foreshore (from 150 m deep up to the shoreline) deepened by 40 or 80 m along the axis,
beside it (a lens), or across, at mid and full Mass, with and without the funnel and the reflector
(`spikes/water-big-wave/DREDGE.md`). Run-up moved by x0.914 to x1.082, one valley cell either way,
and the best case moved 13.8 million m^3 of earth, about two fifths of the biggest rockslide. The
Funnel's banks give x1.24 to x1.55. The family keeps its banks and drops the dredge.

## 6. The economy comes from the solver

A starting formula, to be replaced by tuned tables:

```
spray earned = round(10 * (runUp / stageUnit) ^ 1.5) + first-time flag bonuses
cost of level n in a family = base * 1.6 ^ n
```

Pacing targets the tuning must hit (design intent):

| | Target |
|---|---|
| First purchase | After the first run, always |
| First ten minutes | Something new every one or two runs |
| Longest wait | Never more than three runs with neither a purchase nor a new best |
| Stage lengths | Pond 10 min, Lake 25, Fjord 35, Sea 40, Mountain 30 (about 2 h 20 min), with 35 s per run |
| Dead ends | None: every stage can be finished by a player who buys in any order |

How to get there (milestone C3):

1. **Sweep tool.** `spikes/water-big-wave/sweep.mjs` (built in C2 for the pond; it lives under
   `spikes/` because it is a design check, not part of the water package) runs `WaterRef` in
   Node on a stage's real grid and `dt` for every mass and impact level, from the fixed drop point
   and from a grid of aim candidates, and writes `games/big-wave/content/tuning/<stage>.physics.json`.
   `economy.mjs` turns that into costs and rewards (`<stage>.json`) and `REPORT.md`.
   `npm run spike -w games/big-wave` runs both. The smoke test checks that the GPU reproduces
   the table run for run; walls and dredging join the sweep in C3.
2. **A scripted buyer.** A test plays each stage from that table: it always buys the purchase
   with the best run-up gain per cost, uses the designer's reference placements for walls, and
   counts runs. Assert the pacing targets within 20%.
3. Adjust costs and rewards, not physics, until it passes. If a target cannot be met without
   faking the water, change the target and say so.

Tuning tables are valid only for the `dt` they were made with (`docs/water-core.md`, section 2).

**As built for the pond (C2).** The search over the starting formula settled on power 1 rather
than 1.5 and a cost growth of about x3.5 per level rather than x1.6, because each Mass level
roughly doubles the run-up; the exact numbers are in `spikes/water-big-wave/REPORT.md`. The
pond's pacing targets, scaled to the slice: finish in 10 to 16 runs, first purchase after run
1, never more than three runs with neither a purchase nor a new best, and Aim bought by run 7 with
at least five runs played with it before the post, because the slice exists to show Aim changing
how the player thinks (`TARGETS` in `rules/economy.ts`). `test/economy.test.ts` recomputes the economy from the
physics table and fails if the committed numbers differ, and replays the scripted buyer.

**As built for the lake (C3).** The same search and the same buyer, per stage. The lake's targets:
finish in 12 to 20 runs, the Reflector bought by run 7 with at least five runs played with it,
and the same first-purchase and longest-wait rules. Each stage keeps its own spray, so the pond's
leftovers do not buy half the lake. The buyer finishes the lake on run 14 and buys the Reflector
after run 7; the table and its purchases are in `spikes/water-big-wave/REPORT.md`. The test also
checks that each stage's new idea is needed: with every other level owned and without it (and at
every lower level of the other wall family), the finish stays dry from every aim point the sweep
tried.

**As built for the fjord (C3).** The same again. Targets: finish in 14 to 22 runs, the Funnel
bought by run 9 with at least five runs played with it, and the same first-purchase and
longest-wait rules. The script chose Mass 20, 70, 245, 860; Impact 180, 630; Reflector 40, 140,
490; Funnel 260, 910, 3185. The buyer buys the first Funnel after run 8 and finishes on run 15,
flags first wetted on runs 9, 13 and 15.

## 7. Look, sound, controls

- A raised three-quarter camera over a small, toy-like landscape; it pulls back as the stages
  grow. As built (C3), the pond and the lake keep one fixed camera; the fjord, 5 km long, aims from
  behind the drop looking up its length, and while a run plays the camera glides to above the head
  (25 to 55 simulated seconds after impact) and back when the score card shows (owner question 13). Flat-shaded terrain from a short palette, stylised water with foam on steep fronts, the
  wet line on the beach as the star of the frame. Rendering notes are in `docs/water-core.md`.
- No characters. A hut, a boathouse, a town of boxes: things for the water to reach.
- Sound: a plop to a detonation across the stages, rushing water scaled to the wave, a rising
  tone tied to run-up as the water climbs, a bell when a flag is wetted. Sources as for House
  Edge: recorded by the owner where possible (water is easy to record), CC0 libraries, synthesis
  for tones. Nothing generated.
- Controls: pointer or stick to aim, one button to drop, drag to draw walls and dredge, one
  button to fast-forward or skip. Fully playable on a gamepad and on a Steam Deck.
- Text: very little. Upgrade names and one line each, stage names, a few prompts. About 80
  strings, all `ai-draft` until the owner rewrites them.

## 8. Implementation

```
games/big-wave/src/
  rules/stages.ts     stage definitions: grid, cell, dt, depth, generator seed, flags, finish line
  rules/shop.ts       families, levels, costs; what each level means as solver input
  rules/progress.ts   currency, owned levels, bests, purchases: pure, unit-tested
  rules/run.ts        the run as a state machine: aim, falling, simulating, settling, scored
  sim/setup.ts        turns stage + owned upgrades + terrain edits into WaterSim calls
  rules/drawn.ts      the walls a player drew, as the save holds them (as built)
  sim/walls.ts        drawn walls: cells, budgets, shortening to fit, erasing (as built)
  view/               terrain, water, objects, camera, flags, the best-run marker
  ui/                 shop, score card, stage card
  main.ts
```

- The rules decide when a run ends: a fixed number of solver steps after the drop for each stage
  (long enough for the wave to reach the shore and fall back). Do not end runs on a wall-clock
  timer. As built, Skip does not cut the run short: it runs the remaining solver steps at about
  160 a frame, so a skipped run scores exactly what a watched one does (owner question 4 in
  `docs/questions/C.md`). Playback speed follows a schedule by simulated time: x1 for the
  splash, x2 while the wave crosses, x1 on the beach, x3 for the tail.
- Run-up comes from `WaterSim.stats({ region: targetShore })`. Reads arrive a frame or two late;
  the score card waits for the read that follows the final step.
- GPU results differ slightly between machines. Compare against finish lines and flags with a
  margin of half a cell of height, and show run-up rounded to the stage's display precision.
- Save (version 4 since drawing): the stage being played and one record per stage reached
  (spray, owned levels, best, flags, runs, aim point, drawn walls per family). Version 1 saves (the
  pond alone), version 2 saves (no Funnel family) and version 3 saves (no drawn walls) migrate, one
  version at a time; a family absent from `drawn` stands on its helper. The water itself is never
  saved; a run in flight is abandoned on quit.
- `window.__test` adds `drop(x, y)`, `finishRun()` (steps to the end with no rendering between),
  `lastRun()`, `stage(key)` (travel, as the buttons do) and `restore(save)` (load a save in memory,
  for screenshots of later stages).
- Stages are loaded one at a time: moving between them (from the done card, or the travel button
  between runs) disposes the stage's solver and scene and builds the next.

Tests:

- `test/progress.test.ts`: buying, flags, the finish, save and load, the version 1, 2 and 3
  migrations, drawn walls saved and checked on load, stage unlocks up to the fjord.
- `test/walls.test.ts`: a level's wall budget is the helper's cell count; a wall that fits is
  placed whole, one that does not is shortened and never over budget; crossing walls pay once for
  shared cells; walls never stand on the scored strip and every flag is inside it; erasing frees
  the cells; drawn walls replace the helper for their family only; saved records are checked.
- `test/setup.test.ts`, for every stage: each upgrade level produces the solver inputs the shop
  says it does; dt is stable for the biggest splash and the depth guard trips before it is not; the
  stage hash ignores display and pacing fields. Also the lake's buoy line, the reflector walls, the
  funnel's walls (mirrored, wider each level, never on the scored strip), and that the game and the
  sweep build the walled bed the same way (`wallsBed`).
- `test/run.test.ts`: the run state machine (fall, solver steps, speed schedule, skip, aim).
- `test/economy.test.ts`, for every stage: the economy equals what the script makes of the
  physics table, the scripted buyer meets the pacing targets, there are no dead ends, and the
  stage's new idea is needed.
- `test/smoke.cjs`: a drop from the keyboard, one from the mouse with Skip, the shop, a reload;
  every run's GPU run-up against `WaterRef`'s number for the same set-up; a scripted player who
  buys what the sweep's buyer bought and finishes the pond; then the travel button to the lake, a
  click past the buoy line, the lake's shop, a lake run against the sweep, a reload that comes back
  to the lake, and the scripted player finishing the lake; then the done card's button to the
  fjord, the fjord's shop, a fjord run against the sweep with the camera following the wave and
  coming back, and the scripted player finishing the fjord; then the wall tools on the finished
  fjord: W opens them, a mouse drag builds a funnel wall with its preview, a click takes it down,
  the pad's A, stick and A build one and B takes it down, a run plays with a drawn wall, a reload
  keeps it, and Helper puts the helper back. Screenshots: out/aim.png,
  out/wave.png, out/card.png, out/shop.png, out/pause.png, out/smoke.png (the pond's done card),
  out/post.png, out/lake-aim.png, out/lake-shop.png, out/lake-wave.png, out/lake-reflector.png,
  out/lake-done.png, out/fjord-aim.png, out/fjord-shop.png, out/fjord-wave.png,
  out/fjord-funnel.png, out/fjord-done.png, out/fjord-draw.png, out/fjord-drawn.png,
  out/fjord-walls.png.

## 9. Milestones

**C2. The slice: the pond.** Fixed drop point, then aiming; the wave; the wet line and the best
marker; run-up measured and shown; rewards; a shop with six purchases (three of Mass, two of
Impact, Aim); two flags and the finish post; auto fast-forward and skip; save; pause when the kit
has it.
Done when the owner can play ten minutes from a link or `npm run dev` and finish the pond, the
smoke test passes, and the report gives seconds per run and the purchases a scripted player made.
This is gate G1: does the owner want one more run?

**C3. Economy, lake, fjord.** The sweep tool and tuning tables, the scripted buyer test, the
reflector and funnel tools with drawing and erasing, stages 2 and 3, the resonance test and its
verdict.

**C4. Sea, mountain, ending, sandbox, demo.** Stages 4 and 5, the ending, the sandbox, sound,
camera work, the demo cut (the pond and the lake up to its first reflector), reel scripts, store
screenshots. Then the release content check. This is gate G2.

## 10. Risks and open questions

- **A toy, not a game.** If the pond is fun for three minutes and then only bigger, the game
  fails. The slice has to show the first idea-upgrade (Aim) changing how the player thinks.
- **Incrementals are crowded.** 54 idle games reached Steam in a single week in August 2026. The
  simulation and the beach line are the difference; if they do not read in a five-second clip,
  the store page will not carry it.
- **Speed on real hardware is unmeasured.** The owner's first hardware check covers it. Keep the
  256 x 256 fallback.
- **Run length.** 35 seconds per run is a guess. If watching the wave is the dull part, shorten
  the basin, not the physics.
- **The late stages may not look bigger.** A sea at 200 m cells can look like the pond. Scale has
  to be sold by the things the water reaches and by the camera.
- **Phones.** The browser demo is desktop-only for now: many phones cannot run the solver
  (`docs/water-core.md`, section 8).
- **For the owner:** the title; whether the last stage's cause is named (an asteroid has a tone
  that a pebble does not).
