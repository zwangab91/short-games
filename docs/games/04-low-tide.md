# 04. Low Tide

**Parked.** Opens once the water core has shipped inside Big Wave's slice and that slice has
passed gate G1.

## Pitch

A valley has flooded. You stand on the ridge with a bucket. Empty it. First by hand over the
edge, then with a hand pump, a hose, a trench you dig yourself, a sluice, turbines. The falling
waterline is the progress bar, and what it uncovers pays for the next tool. Three to four hours.

## Why it might sell

- A Game About Digging A Hole: one chore, one upgrade loop, $4.99, over a million copies
  (developer-reported), with a sequel ("...Together") released 4 December 2026.
- Two recent single-activity sims cited for this slot in the ranking: Potato Please ($9.99, about
  448,000 copies since 3 November 2026) and Playrooms ($6.99, about 232,000 since 4 November
  2026). Both figures are third-party estimates; the range for the first is 201,000 to 971,000.
- Water that really flows downhill through a trench the player dug is something the neighbours
  do not have.

## Why it might not

- Neighbours with similar titles exist (DrainSim, Let's Bail). Only their titles are known here;
  look at them before starting.
- A bucket against a valley is a problem of scale: the numbers must jump by tens with each tool
  without the water ceasing to look like water.

## Core loop

Move water out, by any route that works. Uncovered ground yields scrap to sell. Buy tools.
Discover that digging a channel through the ridge does more than any pump, and that the water
will find its own way if you let it.

## Reused

`@short/water` with `setSource` (pumps, the outlet) and `editBed` (digging, dams, breaching).
The kit. Big Wave's terrain and water rendering.

## Prototype slice

A first-person walk on a 256 m valley (512 x 512 cells of 0.5 m) with a bucket, a hand pump and
a spade that lowers the bed where you dig. An outlet at the valley mouth removes whatever reaches
it. A waterline gauge.

**Done when** a tester can lower the lake visibly in ten minutes by digging one trench.

## Gate

The tester keeps digging after the ten minutes are up.

## Tech notes and risks

- The player walks on the heightfield with a simple kinematic controller. No physics engine until
  loose objects are needed (then Rapier).
- The solver is two-dimensional: no waterfalls, no pressure in hoses. Pumps and hoses are sources
  and sinks; make that look right, do not simulate it.
- First-person rendering needs more art than a top-down toy. Keep it sparse: mud, water, sky,
  a few tools.

## Slice plan (demo sprint, 15 December 2026)

Session I's work order for the prototype slice above. Folder `games/low-tide/` (a copy of the
template). Design-check script `spikes/low-tide-drain/drain.py`. Sprint rules:
`docs/demo-sprint.md`. Read `docs/water-core.md` as well: this slice is built on `@short/water`.

**Depends on Session C.** I2 and I3 need `WaterSim` on main (milestone C1). I1 needs only the
reference solver in `spikes/water-ref/`, so start there and check `reports/C.md` when it is done.

### What the owner plays

A small pond held behind a low ridge, a lower valley beyond it, and three tools. Ten minutes.

1. **The bucket.** Scoop, walk to the ridge, tip. The gauge moves by a hair.
2. **The hand pump.** Set it down and it runs by itself. Slightly more than a hair.
3. **The spade.** Dig a notch through the ridge. Water finds it, and the pond empties while you
   watch.

That reversal is the game in miniature: the brief's "discover that digging a channel through the
ridge does more than any pump".

### Scale: the arithmetic to check

The brief asks for a 256 m valley. The slice uses a smaller one, because a trench must drain it
inside ten minutes.

- Pond about 30 m by 20 m, 1.5 m deep: 600 m^2, about 900 m^3.
- A notch 1 m wide and 0.5 m below the water passes very roughly `0.6 * width * depth^1.5 *
  sqrt(g)`, about 0.66 m^3/s. Dropping the pond by 0.5 m (300 m^3) then takes about 7.5 minutes.
- A 20-litre bucket is 45,000 trips. A pump at 10 litres a second is 25 hours.

So the three tools differ by factors of tens, as the brief wants, and only the trench finishes.
This is hand arithmetic for a real weir. The solver is not a real weir (`docs/water-core.md`,
section 8: surges over dry ground are slow), so the script measures what the solver actually does.

### The design-check script

`spikes/low-tide-drain/drain.py` imports the reference solver from `spikes/water-ref/` and writes
`drain.json` and `REPORT.md`:

- The valley as a height field from a seeded generator: pond, ridge (1.2 m above the water, 6 m
  thick), lower valley, outlet at the map edge. 256 by 256 cells of 0.5 m for the game; run the
  experiments at 128 by 128 cells of 1 m as well and report how much the answers differ.
- Pond level against time for: bucket only, pump only, and a trench at three cross-sections.
- The trench that lowers the pond by at least 0.3 m in under five minutes after it breaks
  through. That is the slice's target. If none does, shrink the pond or speed up game time by a
  stated factor, and say which you chose.
- The largest water depth seen, and the time step it needs (`docs/water-core.md`, section 5).

### Rules

Pure TypeScript, tested against `WaterRef` on a small grid. The water itself is `@short/water`.

- **Walking.** A point on the height field with the eye 1.7 m above the ground. 3 m/s on land,
  slower in water, stopped by water deeper than 1.2 m and by slopes steeper than 45 degrees.
- **Bucket.** Scoop removes up to 0.02 m^3 from the cell at your feet if it is wet; tip adds it
  where you stand (`splash`).
- **Pump.** Placed once. A sink of 0.01 m^3/s at its intake and a source of the same rate 8 m
  away in the direction you faced (`setSource` twice).
- **Spade.** Each dig lowers the bed by 0.15 m in a disc of radius 0.6 m in front of you
  (`editBed`), and takes half a second.
- **Outlet.** A sink along the valley mouth removes water that reaches it. Ask Session C to
  confirm that a negative `setSource` never drives depth below zero; test it either way.
- **Gauge.** Pond level from `stats` over the pond's region, shown on a painted staff in the
  water and as a number that keeps enough decimals for the bucket's progress to be visible.

### View and controls

three.js with `createTerrain` and `createWaterSurface` from `@short/water`. First person. Mud,
water, sky, a staff gauge, three tools as simple shapes. Mouse look after a click (pointer lock),
W A S D to walk, 1 2 3 to choose a tool, the left button to use it. Desktop only in the slice.

### Files

```
games/low-tide/src/
  rules/valley.ts     the height field generator and regions (from drain.json)
  rules/walker.ts     movement on the height field
  rules/tools.ts      bucket, pump, spade as calls on a small water interface
  rules/day.ts        state, actions, events, the gauge
  rules/digger.ts     a simulated player who digs the reference trench
  sim/water.ts        the interface, backed by WaterSim in play and WaterRef in tests
  view/  ui/  main.ts
```

`window.__test` adds `dig(policy)` (the simulated player digs the reference trench and waits),
`level()` and `state()`.

### Tests

- `test/tables.test.ts`: the valley and tool numbers equal `drain.json`.
- `test/walker.test.ts`: speed, slope and depth limits.
- `test/tools.test.ts`: the bucket moves exactly its volume; the pump moves `rate x time` within
  1%; a dig changes the bed and not the volume.
- `test/drain.test.ts`: on `WaterRef` at 64 by 64, the reference trench lowers the pond and the
  bucket alone does not, in the same game time.
- `test/smoke.cjs`: the simulated digger opens the trench in the built page and the level falls
  by the target; screenshots before, at breakthrough and after.

### Milestones

**I1. The numbers** (can start before C1). The script, `valley.ts`, `walker.ts`, `tools.ts`
against `WaterRef`, their tests.

**I2. Standing in it** (needs C1). The valley and the water on screen, walking, the gauge.

**I3. Draining it.** Bucket, pump, spade, the outlet, the staff. Demo file.
Done when the simulated digger lowers the pond by the target in the built page and the report
gives the level curve for each tool.

**If there is time:** scrap on the uncovered bed; a hose that moves the pump's outlet.

### Owner questions (defaults taken)

- If the honest solver drains too slowly, speed up time or shrink the pond? Default: shrink the
  pond.
- Should the bucket stay hopeless on purpose? Default: yes; it is the joke that sets up the spade.
