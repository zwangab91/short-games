# Questions from Session C (water core and Big Wave)

Each question gives the default I took so work could go on, and what changes if you answer
differently. Nothing here blocks the build.

## For the owner

### 1. The pond is smaller and coarser than the spec's proposal

The spec proposed 256 x 256 cells of 5 cm (12.8 m square, 0.5 m deep). The slice uses 160 x 112
cells of 10 cm: a 16 m x 11.2 m pond, about 0.5 m deep at the drop, with a beach on the east side,
a cove that narrows into the beach, and an island.

- **Why:** a 10 cm cell lets the solver take 6 ms steps instead of 3 ms, so a run costs about a
  quarter of the GPU work; the sweep that tunes the economy takes 6 minutes instead of 40. The
  physics is scale-invariant (`docs/water-core.md`, section 3), so nothing about the wave's shape
  is lost; the beach is drawn coarser.
- **Default:** keep 160 x 112 at 10 cm.
- **If you want the finer pond:** change `POND` in `games/big-wave/src/rules/stages.ts`, run
  `npm run spike -w games/big-wave`, and the costs follow.

### 2. What falls in the pond

Pebble, cobble, stone, boulder (0.25, 0.5, 1 and 2 cubic metres of displaced water, which is
generous for a pebble: the splash is a mound of that volume, not the stone's own volume). The spec
said "pebble to paving slab". The names are `ai-draft` strings.

- **Default:** these four names. Rewrite them with the other strings.

### 3. Runs are short, so the pond is short

A run is 8 simulated seconds after the impact. With the playback schedule (normal speed for the
splash, x2 while the wave crosses, normal on the beach, x3 for the tail) that is about 6 seconds
of watching, plus half a second of falling and whatever time the player spends aiming. The
scripted buyer finishes the pond in the number of runs given in `reports/C.md` (target 10 to 16),
which is roughly 4 to 6 minutes of play, not the spec's 10.

- **Default:** keep the physics short (the spec's own advice: shorten the basin, not the physics)
  and let you judge the length at gate G1.
- **If you want it longer:** lower the reward scale or add a Mass level in `stages.ts`, rerun the
  spike, and the scripted buyer's run count rises. A longer wait per run would only add watching
  still water.

### 4. Skip runs the rest of the wave fast instead of cutting it off

The spec says the player can skip "to the result once the water has passed its peak". The slice's
Skip instead plays the remaining solver steps at about 160 steps a frame (under half a second), so
a skipped run scores exactly what a watched run scores and the sweep's numbers stay true.

- **Default:** fast-finish skip, available at any time during the wave.
- **If you want a true early end:** the rules need a peak detector and the score card would show
  a run-up the solver did not finish, which can differ from a watched run. I would not.

### 5. No pause menu yet

The kit has no pause menu yet (Session A). Big Wave has nothing to pause between runs; during a
run, the wave keeps going. When the kit's pause lands, Big Wave will use it.

### 6. Still open from the spec

The title, and whether the last stage's cause is named. No default needed until C4.

## For Session I

`@short/water`'s API is unchanged since C1 merged. One addition, nothing removed: `createTerrain`
takes an optional `marks` list and `setTerrainMarks(mesh, marks)` changes it (contour lines at a
bed height, for a best-run line or a target). `docs/water-core.md`, section 5 has the signature.
