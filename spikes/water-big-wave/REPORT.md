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

<!-- stage:lake -->
## Lake

Written by `sweep.mjs` and `economy.mjs` on 2026-12-15. All run-ups come from WaterRef
(the CPU twin of the reference solver) on the stage's real grid (160 x 160 cells of 3 m), dt 0.04 s,
1100 steps (44 s) per run. Run-up is the highest wet bed on the target shore above the still water.
27 aim points tried. Aim is owned from the start.

### Run-up by level, from the fixed drop point and from the best aim point (m)

| Mass (m^3) | Impact radius (cells) | Reflector | fixed point | best aimed | aimed at | peak depth (m) |
|---|---|---|---|---|---|---|
| 4000 | 8 | none | 0.26 | 0.57 | 96, 64 | 21.495 |
| 4000 | 6.5 | none | 0.32 | 0.79 | 96, 32 | 22.064 |
| 4000 | 5 | none | 0.47 | 1.04 | 96, 96 | 23.219 |
| 8000 | 8 | none | 0.70 | 1.21 | 96, 48 | 22.6 |
| 8000 | 6.5 | none | 0.81 | 1.62 | 96, 32 | 23.738 |
| 8000 | 5 | none | 1.04 | 2.12 | 96, 128 | 26.049 |
| 16000 | 8 | none | 1.28 | 2.44 | 96, 32 | 24.811 |
| 16000 | 6.5 | none | 1.54 | 3.10 | 96, 48 | 27.087 |
| 16000 | 5 | none | 2.11 | 3.99 | 96, 32 | 31.708 |
| 32000 | 8 | none | 2.50 | 4.57 | 96, 48 | 29.232 |
| 32000 | 6.5 | none | 3.16 | 5.57 | 96, 96 | 33.784 |
| 32000 | 5 | none | 3.96 | 6.80 | 96, 112 | 43.025 |
| 64000 | 8 | none | 4.69 | 8.23 | 96, 128 | 38.074 |
| 64000 | 6.5 | none | 5.57 | 9.16 | 96, 96 | 47.177 |
| 64000 | 5 | none | 6.66 | 10.41 | 96, 80 | 65.661 |
| 4000 | 8 | 8 cells |  | 0.65 | 96, 48 | 21.495 |
| 4000 | 6.5 | 8 cells |  | 0.83 | 96, 64 | 22.064 |
| 4000 | 5 | 8 cells |  | 1.21 | 96, 64 | 23.219 |
| 8000 | 8 | 8 cells |  | 1.33 | 96, 64 | 22.6 |
| 8000 | 6.5 | 8 cells |  | 1.73 | 96, 128 | 23.738 |
| 8000 | 5 | 8 cells |  | 2.36 | 96, 48 | 26.049 |
| 16000 | 8 | 8 cells |  | 2.58 | 96, 96 | 24.811 |
| 16000 | 6.5 | 8 cells |  | 3.24 | 96, 32 | 27.087 |
| 16000 | 5 | 8 cells |  | 4.35 | 96, 64 | 31.708 |
| 32000 | 8 | 8 cells |  | 4.80 | 96, 64 | 29.232 |
| 32000 | 6.5 | 8 cells |  | 6.01 | 96, 112 | 33.784 |
| 32000 | 5 | 8 cells |  | 7.34 | 96, 112 | 43.025 |
| 64000 | 8 | 8 cells |  | 8.44 | 96, 96 | 38.074 |
| 64000 | 6.5 | 8 cells |  | 9.87 | 96, 128 | 47.177 |
| 64000 | 5 | 8 cells |  | 10.41 | 96, 80 | 65.661 |
| 4000 | 8 | 13 cells |  | 0.70 | 96, 80 | 21.495 |
| 4000 | 6.5 | 13 cells |  | 0.98 | 96, 80 | 22.064 |
| 4000 | 5 | 13 cells |  | 1.39 | 96, 80 | 23.219 |
| 8000 | 8 | 13 cells |  | 1.41 | 96, 80 | 22.6 |
| 8000 | 6.5 | 13 cells |  | 1.95 | 96, 80 | 23.738 |
| 8000 | 5 | 13 cells |  | 2.64 | 96, 80 | 26.049 |
| 16000 | 8 | 13 cells |  | 2.77 | 96, 80 | 24.811 |
| 16000 | 6.5 | 13 cells |  | 3.24 | 96, 32 | 27.087 |
| 16000 | 5 | 13 cells |  | 4.38 | 96, 64 | 31.708 |
| 32000 | 8 | 13 cells |  | 5.32 | 96, 80 | 29.232 |
| 32000 | 6.5 | 13 cells |  | 6.77 | 96, 80 | 33.784 |
| 32000 | 5 | 13 cells |  | 7.35 | 96, 96 | 43.025 |
| 64000 | 8 | 13 cells |  | 8.90 | 96, 80 | 38.074 |
| 64000 | 6.5 | 13 cells |  | 10.41 | 96, 80 | 47.177 |
| 64000 | 5 | 13 cells |  | 11.96 | 96, 80 | 65.661 |
| 4000 | 8 | 18 cells |  | 0.70 | 96, 64 | 21.495 |
| 4000 | 6.5 | 18 cells |  | 0.98 | 96, 64 | 22.064 |
| 4000 | 5 | 18 cells |  | 1.39 | 96, 80 | 23.219 |
| 8000 | 8 | 18 cells |  | 1.41 | 96, 64 | 22.6 |
| 8000 | 6.5 | 18 cells |  | 1.95 | 96, 64 | 23.738 |
| 8000 | 5 | 18 cells |  | 2.64 | 84, 64 | 26.049 |
| 16000 | 8 | 18 cells |  | 2.77 | 96, 64 | 24.811 |
| 16000 | 6.5 | 18 cells |  | 3.33 | 96, 48 | 27.087 |
| 16000 | 5 | 18 cells |  | 4.85 | 84, 64 | 31.708 |
| 32000 | 8 | 18 cells |  | 5.34 | 96, 64 | 29.232 |
| 32000 | 6.5 | 18 cells |  | 6.77 | 96, 64 | 33.784 |
| 32000 | 5 | 18 cells |  | 8.19 | 96, 96 | 43.025 |
| 64000 | 8 | 18 cells |  | 8.90 | 84, 80 | 38.074 |
| 64000 | 6.5 | 18 cells |  | 10.41 | 84, 80 | 47.177 |
| 64000 | 5 | 18 cells |  | 11.96 | 96, 80 | 65.661 |

Flags stand at 3.15, 6.01, 10.41 m (the last is the finish).

### Economy chosen by designEconomy()

```json
{
 "reward": {
  "unit": 0.29,
  "power": 1,
  "scale": 10
 },
 "margin": 0.3814,
 "flagBonus": [
  80,
  160,
  0
 ],
 "costs": {
  "mass": [
   20,
   70,
   245,
   860
  ],
  "impact": [
   30,
   105
  ],
  "aim": [],
  "reflector": [
   40,
   140,
   490
  ]
 }
}
```

### The scripted buyer

Buys, whenever it can afford it, the next level with the best run-up gain per cost; aims at the reference point once it owns Aim.

| Run | Run-up (m) | Earned | Purchases after it |
|---|---|---|---|
| 1 | 0.57 | 20 | mass 1 (20) |
| 2 | 1.21 | 42 |  |
| 3 | 1.21 | 42 | mass 2 (70) |
| 4 | 2.44 | 84 | impact 1 (30), reflector 1 (40) |
| 5 | 3.24 | 192 |  |
| 6 | 3.24 | 112 | mass 3 (245) |
| 7 | 6.01 | 367 | impact 2 (105), reflector 2 (140) |
| 8 | 7.35 | 254 |  |
| 9 | 7.35 | 254 |  |
| 10 | 7.35 | 254 | mass 4 (860) |
| 11 | 11.96 | 412 |  |

Finished on run 11; flags first wetted on runs 5, 7, 11; longest wait with neither a purchase nor a new best: 1 runs.
Targets: finish in runs 12 to 20, wait at most 3, first purchase after run 1, reflector by run 7 (bought after run 4) with at least 5 runs played with it. **MISSED.**

<!-- /stage:lake -->
