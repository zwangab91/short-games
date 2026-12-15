| Check | Result | Pass |
|---|---|---|
| volume conserved (islands, big splash, 6000 steps) | relative drift 0.0e+00, min depth 0.0e+00 | yes |
| wave speed = sqrt(g * depth) | depth 1 m: 3.12 vs 3.13 m/s; depth 4 m: 6.25 vs 6.26 m/s; depth 16 m: 12.50 vs 12.53 m/s; depth 64 m: 24.99 vs 25.06 m/s | yes |
| stable time step (energy growth over 3000 steps) | CFL 0.3: x1.06; CFL 0.5: x1.09; CFL 0.7: x1.13; CFL 0.9: x1.17; CFL 1.05: x1.21; CFL 1.3: blows up | yes |
| waves grow in shallow water (Green's law) | amplitude x2.03 going from 40 m to 2.5 m; Green's law says x2.00 | yes |
| dam break onto a dry bed (no negative depth, front advances) | after 10.0 s the front has travelled 56 m; an ideal frictionless front would have travelled 140 m; min depth 0.0e+00 | yes |
| bigger splash, higher run-up | 2e+04 m^3 -> 2.2 m; 8e+04 m^3 -> 6.8 m; 3e+05 m^3 -> 19.7 m; 1e+06 m^3 -> 44.2 m; 5e+06 m^3 -> 65.2 m; run-up grows like volume^0.63 | yes |
