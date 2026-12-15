| Splash volume | Setup | Run-up on the beach (m) | vs baseline |
|---|---|---|---|
| 8e+04 m^3 | baseline | 6.8 | x1.00 |
| 8e+04 m^3 | reflector | 9.2 | x1.34 |
| 8e+04 m^3 | funnel | 8.0 | x1.17 |
| 8e+04 m^3 | reflector + funnel | 16.2 | x2.37 |
| 8e+04 m^3 | same volume as two halves, second after 17 s | 6.8 | x1.00 |
| 8e+04 m^3 | twice the volume in one splash | 10.3 | x1.51 |
| 3e+05 m^3 | baseline | 17.3 | x1.00 |
| 3e+05 m^3 | reflector | 25.5 | x1.47 |
| 3e+05 m^3 | funnel | 27.8 | x1.61 |
| 3e+05 m^3 | reflector + funnel | 39.5 | x2.28 |
| 3e+05 m^3 | same volume as two halves, second after 17 s | 15.0 | x0.87 |
| 3e+05 m^3 | twice the volume in one splash | 30.2 | x1.74 |

## Resonance trial (15 December 2026)

`python3 focus.py resonance` (about 2.5 minutes; writes `resonance.json`). Does dropping stones in
rhythm with a basin's sloshing pump it higher than dropping them together? This is the test
`docs/games/02-big-wave.md` section 5 set for the "second and third stones" family.

Set-up: a closed basin (walls on every edge), 20 m deep, 4 m cells, a 1:3 beach from x = 100 to the
east wall; drops at the west end (x = 8), each a Gaussian mound of radius 5 cells. Two basins: a
channel 16 cells wide, where nothing spreads sideways and resonance has its best chance, and a pond
80 cells wide. T is the lengthwise sloshing period, measured from a single drop as the strongest
peak of the width-averaged water level at the west end (it matches the textbook 2L/sqrt(gh) within
13%). Timed variants: four drops every 0.25 T to 2 T, at the drop point's own strongest period where
that differs, and dropped on a crest at the drop point about once per period (the best a player
could time it). Run-up here is the highest water surface over wet beach cells: the highest wet bed,
which the game scores, moves in 1.33 m steps on this beach, too coarse to compare variants with.

Run-up: the highest water surface on the wet beach, m above the still level. T: the lengthwise sloshing period.

| Basin | Drop volume (m^3) | T (s) | One drop | Four at once | Four timed, best | Timing that did best | Timed / at once |
|---|---|---|---|---|---|---|---|
| channel 120 x 16 | 2e+04 | 64.3 (formula 61) | 7.21 | 28.72 | 12.86 | every 1 T | x0.45 |
| channel 120 x 16 | 8e+04 | 64.3 (formula 61) | 28.72 | 135.45 | 55.35 | on a crest at the drop point, about every T | x0.41 |
| pond 120 x 80 | 2e+04 | 69.2 (formula 61) | 2.82 | 11.22 | 4.34 | every 0.25 T | x0.39 |
| pond 120 x 80 | 8e+04 | 69.2 (formula 61) | 11.22 | 52.53 | 26.71 | every 0.25 T | x0.51 |

Verdict: four timed drops never beat four at once by x1.5: replace the family with a second reflector tier.

**Verdict: cut it.** Four timed drops reach 0.39 to 0.51 of four dropped at once, at every spacing,
in both basins, at both sizes. Four timed drops beat one drop by x1.5 to x2.4; four at once beat
one drop by x4.0 to x4.7. The trial does not say why pumping fails (a guess: each mound sends most of
its energy to the beach on its own, and friction and the beach drain the slosh between drops), only
that it does in this solver. By the spec's rule, the "second and third stones" family is replaced
with a second reflector tier.

