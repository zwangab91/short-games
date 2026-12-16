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

### 5. Still open from the spec

The title, and whether the last stage's cause is named. No default needed until C4.

### 6. The lake is smaller than the spec, and its finish is lower

The spec's lake is 256 x 256 cells of 2 m with the finish at 15 m. As built it is 160 x 160 cells
of 3 m (477 m square, the same cell count class as the pond, so a run costs about the same on a
weak GPU), and the finish is the boathouse sill at 10.4 m. The solver reaches about 12 m at most
on this lake from the allowed drop zone; 15 m would need a bigger fall or a narrower bay.

- **Default:** keep 160 x 160 at 3 m and the finish at 10.4 m, which the second Reflector level
  reaches with the biggest fall.
- **If you want 15 m:** add a sixth fall (128,000 m^3) or narrow the bay in `stages.ts`, rerun
  `npm run spike -w games/big-wave` (about 6 minutes for the lake), and the tables follow.

### 7. The Reflector is a helper, not drawing, in this build

The spec has the player drawing wall segments that a helper snaps to a parabola. This build has
only the helper: each level is a longer parabola that stands behind the drop point and moves with
the aim marker. That kept the sweep honest (each level is one wall shape, so the tuning table
covers every wall a player can have) and fit tonight.

- **Default:** ship the demo with the helper; drawing and erasing with refunds come with the
  funnel tool.
- **If you want drawing in the demo:** the sweep then has to cover a designer's reference walls
  rather than all walls, as the spec says; about a day.
- **Update, 16 December:** drawing has landed for the Reflector and the Funnel (see question 14).
  The helper stays as the default shape of each level, and the tuning still uses it.

### 8. The lake has a buoy line

Without a limit the best drop is right at the foot of the beach, where a reflector behind the drop
changes nothing (measured: 12 m without it and 12 m with it), so the stage's new idea would be
pointless. Drops now land west of a line of buoys 42 m off the beach; a click past it moves the
marker to the line.

- **Default:** keep the buoy line.
- **Other ways to the same end:** a shallow shelf in front of the beach, or making the falls come
  from the cliffs only. Both are bigger changes to the stage.

### 9. Each stage has its own spray

Spray left over from the pond would buy most of the lake's first levels, so each stage starts at
zero with Aim (the pond's idea) already owned, as the spec's "ideas carried over, sizes reset" rule
suggests.

- **Default:** separate spray per stage.
- **If you want one purse:** carry the spray over and the lake's costs go up to match; the buyer
  test will say whether the pacing still holds.

### 10. The fjord is smaller than the spec's

256 x 96 cells of 20 m (5.1 km by 1.9 km), against the spec's 384 x 192. A fjord run is 130
simulated seconds (1,625 solver steps); the sweep that sets its prices runs 240 set-ups from 15 aim
points each on the CPU, about 17 minutes on this container's four cores at this size, and the
browser solves the same grid live. The long axis is what makes it a fjord, and it keeps 5 km of it.

- **Default:** keep 256 x 96.
- **If you want the spec's size:** the stage definition takes it; three times the cells and longer
  runs put the sweep at about an hour, and the live solver would need checking on a Steam Deck
  first.

### 11. The fjord's finish is 145.7 m, not 150 m

The finish is the bed height where the tree line starts, at the head of the valley; the valley rises
300 m over 1.1 km, so the post sits at 145.7 m. Flags at 60.0 m and 103.6 m.

The run-up counts along a strip 100 m wide up the valley's axis, where the flags and the trees
are, not across the whole valley: splash up the valley's steep sides reached 172 m while the post
at 145.7 m stayed dry, and a score card saying 172 m beside a dry finish would read as a bug.

- **Default:** 145.7 m, scored along the axis.
- **If 150 m matters:** move the post one cell up the valley and rerun the sweep (about 20
  minutes).

### 12. The funnel is a fixed shape, like the reflector

The spec's funnel is drawn by the player (raise banks or dredge along a stroke, up to a budget).
As built it is a helper again: each level stands two walls 200 m high at the head of the fjord,
from a mouth (18, 30 and 42 cells across for levels 1 to 3, 10, 22 and 34 cells out from the
shoreline) to a throat at the shoreline, then a channel 6 cells wide running up the valley past
the finish. It does not follow the aim marker: the head of the fjord does not move. The walls are
that tall because the biggest falls throw a wave of about 100 m at the head: 60 m walls were
overtopped and changed the run-up by -10% to +10% (measured), 200 m walls add 30% to 60%.

- **Default:** the fixed funnel, three levels.
- **If you want drawing now:** same answer as question 7: drawing with a budget and refunds,
  with the helper as one way to draw, about a day for both tools.
- **Update, 16 December:** drawing has landed (question 14). Dredging (lowering the bed) was
  measured and cut: x0.91 to x1.08 on the fjord (`spikes/water-big-wave/DREDGE.md`).

### 13. The camera follows the wave in the fjord

The fjord is 5 km long, so a single camera that shows the drop point shows the head of the fjord
small. While a fjord run plays, the camera glides from behind the drop to above the head (from 25
to 55 simulated seconds after impact) and back over about 1.5 s when the score card shows. Display
only: the solver and the scoring do not see the camera. The pond and the lake keep their fixed
cameras.

- **Default:** follow in the fjord only.
- **Alternatives:** a fixed camera, or a button to switch between the two views.

### 14. Drawing walls: the budget is the helper's length, and the tuning assumes the helper

Players can now draw their own Reflector and Funnel walls between runs (the Walls button, W, or X
on a pad). How it is built, and the choices taken:

- **The budget is the helper's cell count.** Each owned level buys exactly as much wall as that
  level's helper uses (on the fjord, 2360 m of Funnel at level 1), so drawing never buys more
  wall, only a different shape. Buying a level adds its length; taking a wall down returns its
  length (the spec's "erased for a full refund", paid in wall rather than spray).
- **Drawn walls replace the helper.** A family stands either on its helper or on what the player
  drew, never both: drawing the first wall takes the helper down, the Helper button puts it back.
- **Straight walls only, one cell thick,** the same height as the helper's (10 m for a reflector,
  200 m for a funnel). No snapping to a parabola: the helper is the parabola.
- **Banks only.** The spec's dredging (lowering the bed) was measured first and cut: deepening the
  fjord's foreshore by 40 or 80 m, in three shapes, moved run-up by x0.91 to x1.08, one valley cell
  either way, for up to 30.8 million m^3 of earth (`spikes/water-big-wave/DREDGE.md`). The spec
  now says so, next to resonance.
- **The tuning tables and the scripted buyer still use the helpers.** A player's own walls can do
  better or worse than the helper; the sweep does not try every drawing. Flags and the finish
  are measured inside the scored strip, where walls cannot stand, so no wall can score by itself.
- **Default:** as built. **If you want** a snap-to-parabola assist or curved strokes, say which;
  each is a few hours. Dredging could come back on a stage with a wide shallow shelf, where
  deepening matters more than on the fjord's steep foreshore. If you want drawn walls to stay out of the demo, the Walls button
  can be hidden on the lake in one line.

## For Session I

`@short/water`'s API is unchanged since C1 merged. Two additions, nothing removed: `createTerrain`
takes an optional `marks` list and `setTerrainMarks(mesh, marks)` changes it (contour lines at a
bed height, for a best-run line or a target), and `createWaterSurface` takes `normalScale`, which
steepens the shading of small waves without moving the surface (Big Wave uses 4).
`docs/water-core.md`, section 5 has the signatures.
