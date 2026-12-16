# Big Wave: dredging the fjord, measured

Written by `node spikes/water-big-wave/dredge.mjs`. WaterRef on the fjord (256 x 96 cells of 20 m, dt 0.08 s, 130 s a run), from the sweep's best aim point for each set-up. The foreshore is every wet cell from x 176 to the shoreline at x 200, where the bed climbs from 150 m deep to the beach. Dredges: `axis`, a channel 7 cells wide along the fjord's axis; `sides`, the strips 4 to 12 cells either side of it, leaving the axis shallow (a lens); `all`, the whole foreshore. Run-up is the highest wet ground on the scored strip, so it moves in steps of one valley cell (about 5.5 m of height).

| Mass | Impact | Reflector | Funnel | Dredge | Earth moved (million m^3) | Run-up (m) | Against none |
|---|---|---|---|---|---|---|---|
| 3 | 1 | 0 | 0 | none | 0.0 | 53.89 | x1.000 |
| 3 | 1 | 0 | 0 | all, 40 m | 15.4 | 53.89 | x1.000 |
| 3 | 1 | 0 | 0 | axis, 40 m | 2.7 | 49.71 | x0.923 |
| 3 | 1 | 0 | 0 | sides, 40 m | 6.9 | 53.89 | x1.000 |
| 3 | 1 | 0 | 0 | all, 80 m | 30.8 | 49.71 | x0.923 |
| 3 | 1 | 0 | 0 | axis, 80 m | 5.4 | 49.27 | x0.914 |
| 3 | 1 | 0 | 0 | sides, 80 m | 13.8 | 49.71 | x0.923 |
| 3 | 1 | 0 | 1 | none | 0.0 | 66.14 | x1.000 |
| 3 | 1 | 0 | 1 | all, 40 m | 15.4 | 66.14 | x1.000 |
| 3 | 1 | 0 | 1 | axis, 40 m | 2.7 | 66.14 | x1.000 |
| 3 | 1 | 0 | 1 | sides, 40 m | 6.9 | 66.14 | x1.000 |
| 3 | 1 | 0 | 1 | all, 80 m | 30.8 | 65.41 | x0.989 |
| 3 | 1 | 0 | 1 | axis, 80 m | 5.4 | 66.14 | x1.000 |
| 3 | 1 | 0 | 1 | sides, 80 m | 13.8 | 65.62 | x0.992 |
| 4 | 2 | 0 | 1 | none | 0.0 | 134.88 | x1.000 |
| 4 | 2 | 0 | 1 | all, 40 m | 15.4 | 140.37 | x1.041 |
| 4 | 2 | 0 | 1 | axis, 40 m | 2.7 | 140.37 | x1.041 |
| 4 | 2 | 0 | 1 | sides, 40 m | 6.9 | 140.37 | x1.041 |
| 4 | 2 | 0 | 1 | all, 80 m | 30.8 | 145.89 | x1.082 |
| 4 | 2 | 0 | 1 | axis, 80 m | 5.4 | 140.37 | x1.041 |
| 4 | 2 | 0 | 1 | sides, 80 m | 13.8 | 145.89 | x1.082 |
| 4 | 2 | 3 | 3 | none | 0.0 | 191.45 | x1.000 |
| 4 | 2 | 3 | 3 | all, 40 m | 15.4 | 197.03 | x1.029 |
| 4 | 2 | 3 | 3 | axis, 40 m | 2.7 | 191.45 | x1.000 |
| 4 | 2 | 3 | 3 | sides, 40 m | 6.9 | 191.45 | x1.000 |
| 4 | 2 | 3 | 3 | all, 80 m | 30.8 | 202.68 | x1.059 |
| 4 | 2 | 3 | 3 | axis, 80 m | 5.4 | 197.03 | x1.029 |
| 4 | 2 | 3 | 3 | sides, 80 m | 13.8 | 196.62 | x1.027 |

Dredging changes run-up by x0.914 to x1.082. The best case (sides, 80 m, at Mass 4, Impact 2) moves 13.8 million m^3 of earth.
