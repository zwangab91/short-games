# Big Wave tuning

One section per stage, each rewritten by `node spikes/water-big-wave/economy.mjs <stage>` (`npm run spike -w games/big-wave` runs every stage).

<!-- stage:pond -->
## Pond

Written by `sweep.mjs` and `economy.mjs` on 2026-12-15. All run-ups come from WaterRef
(the CPU twin of the reference solver) on the stage's real grid (160 x 112 cells of 0.1 m), dt 0.006 s,
1333 steps (8 s) per run. Run-up is the highest wet bed on the target shore above the still water.
48 aim points tried.

### Run-up by level, from the fixed drop point and from the best aim point (cm)

| Mass (m^3) | Impact radius (cells) | fixed point | best aimed | aimed at | peak depth (m) |
|---|---|---|---|---|---|
| 0.25 | 6 | 3.9 | 6.0 | 72, 18 | 0.608 |
| 0.25 | 4.5 | 3.9 | 8.7 | 96, 26 | 0.69 |
| 0.25 | 3.5 | 5.7 | 11.3 | 96, 18 | 0.817 |
| 0.5 | 6 | 7.4 | 14.0 | 88, 18 | 0.717 |
| 0.5 | 4.5 | 9.1 | 16.7 | 88, 18 | 0.885 |
| 0.5 | 3.5 | 9.2 | 20.6 | 96, 82 | 1.142 |
| 1 | 6 | 14.0 | 24.7 | 96, 90 | 0.935 |
| 1 | 4.5 | 18.3 | 27.3 | 96, 50 | 1.278 |
| 1 | 3.5 | 20.6 | 34.9 | 96, 58 | 1.791 |
| 2 | 6 | 27.6 | 38.8 | 96, 74 | 1.376 |
| 2 | 4.5 | 31.9 | 51.3 | 96, 18 | 2.064 |
| 2 | 3.5 | 37.3 | 53.0 | 96, 74 | 3.09 |

Flags stand at 8.7, 19.3, 40.0 cm (the last is the finish).

### Economy chosen by designEconomy()

```json
{
 "reward": {
  "unit": 0.02,
  "power": 1,
  "scale": 10
 },
 "margin": 0.0133,
 "flagBonus": [
  80,
  160,
  0
 ],
 "costs": {
  "mass": [
   20,
   70,
   245
  ],
  "impact": [
   180,
   630
  ],
  "aim": [
   260
  ],
  "reflector": []
 }
}
```

### The scripted buyer

Buys, whenever it can afford it, the next level with the best run-up gain per cost; aims at the reference point once it owns Aim.

| Run | Run-up (cm) | Earned | Purchases after it |
|---|---|---|---|
| 1 | 3.9 | 20 | mass 1 (20) |
| 2 | 7.4 | 37 |  |
| 3 | 7.4 | 37 | mass 2 (70) |
| 4 | 14.0 | 150 |  |
| 5 | 14.0 | 70 |  |
| 6 | 14.0 | 70 | mass 3 (245) |
| 7 | 27.6 | 298 | aim 1 (260) |
| 8 | 38.8 | 194 | impact 1 (180) |
| 9 | 51.3 | 257 |  |
| 10 | 51.3 | 257 |  |
| 11 | 51.3 | 257 | impact 2 (630) |
| 12 | 53.0 | 265 |  |

Finished on run 12; flags first wetted on runs 4, 7, 12; longest wait with neither a purchase nor a new best: 1 runs.
Targets: finish in runs 10 to 16, wait at most 3, first purchase after run 1, aim by run 7 (bought after run 7) with at least 5 runs played with it. **Met.**

<!-- /stage:pond -->
