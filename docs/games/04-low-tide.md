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
