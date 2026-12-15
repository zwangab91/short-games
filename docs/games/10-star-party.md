# 10. Star Party

**Parked.** Opens only if the owner decides to hire an illustrator. Without one it does not
start.

## Pitch

A small, calm game about a telescope in a field. Pick a night, find things in the real sky by
hopping from star to star, bring them into focus, and sketch them into a notebook that slowly
fills. Two to three hours.

## Why it might sell

- Minami Lane: two developers, six months, $4.99, a median play time of 2 h 09 min and $750,000
  gross. Kabuto Park: 20,000 copies in its first week. Both developer-reported. Tiny, warm,
  finishable games at $5 have a dependable audience.
- A real sky, correct for the date and place, is a hook that owners of actual telescopes will
  pass around.

## Why it might not

- The audience buys these games for their drawings. The owner cannot make those, so the game
  depends on a commission.
- Neighbours with similar themes exist (Astronook, Observa; only their titles are known here).

## Core loop

Choose a target from the notebook. Find the nearest bright star by eye. Hop to the target through
the finder. Focus. Hold steady while the seeing settles. Sketch. Unlock fainter targets and a
better eyepiece.

## Reused

The kit. The owner's physics background, for a sky that is right.

## Prototype slice

The sky from a public-domain star catalogue for one date and latitude, a finder view and an
eyepiece view, star-hopping to three targets, a focus control.

**Done when** a tester can find all three without a tutorial.

## Gate

The owner commits a budget for an illustrator. The prototype only has to show that finding a
target feels calm and not fiddly.

## Tech notes and risks

- Star positions come from a catalogue with a licence that allows it; record the catalogue in the
  asset ledger like any other file.
- Planets and the Moon need ephemeris formulas. Low-precision ones are enough; test them against
  published positions.
- Everything that makes the game sell (characters, notebook, interface) is drawn by the
  commissioned artist, and none of it by a model.

## Slice plan (demo sprint, 15 December 2026)

Session F's work order for the prototype slice above. Folder `games/star-party/` (a copy of the
template; replace the cube). Design-check script `spikes/star-party-sky/sky.py`. Sprint rules:
`docs/demo-sprint.md`.

The slice answers one thing: does finding a target by hopping from star to star feel calm, or
fiddly? Nothing here needs the illustrator. Everything the game would be sold on does.

### What the owner plays

A field at night, three views of the same sky, three targets.

- **By eye**: 70 degrees of sky above a dark horizon.
- **Finder**: 6 degrees, with a cross-hair.
- **Eyepiece**: 1 degree, soft until focused, shimmering until the telescope has been still for a
  moment.

The notebook names a target and the stars to hop along. Point by eye, switch to the finder, hop,
switch to the eyepiece, focus, hold still. The page fills in.

| Order | Target | Route | Why this one |
|---|---|---|---|
| 1 | The Pleiades (M45) | Visible by eye, north-west of Aldebaran | Teaches pointing and the three views |
| 2 | The Orion Nebula (M42) | Down from the middle star of Orion's Belt | One short hop |
| 3 | The Andromeda Galaxy (M31) | Mirach, then Mu, then Nu Andromedae | A real three-step hop |

### The sky

Pure TypeScript in `rules/sky.ts`.

- **When and where.** 15 December 2026, 21:00 Mountain Standard Time, at Flagstaff, Arizona
  (35.2 degrees north, 111.65 degrees west), a city known for its dark sky. Computed here on
  15 December, the local sidereal time then is about 2 h 13 m, which puts the Pleiades
  67 degrees up, the Andromeda Galaxy 71 and the Orion Nebula 27. The script must
  reproduce this.
- **Sidereal time.** Greenwich mean sidereal time in degrees is `280.46061837 + 360.98564736629 *
  (JD - 2451545.0)`. Local sidereal time adds the longitude.
- **Where a star is.** Hour angle is sidereal time minus right ascension; altitude and azimuth
  follow from the usual two formulas. No refraction. No precession: catalogue positions are for
  the year 2000 and the whole sky is off by up to 0.4 degrees together, which no player can see.
- **Projection.** Stereographic, centred where the telescope points, for all three views.
- **Time passes** at the real rate, counted in steps: the sky turns 15 degrees an hour. In the
  eyepiece the telescope tracks by default, so a found target stays found. A switch turns
  tracking off.

### The catalogue

The Yale Bright Star Catalogue, fifth edition: about 9,100 stars to magnitude 6.5.

- **Source to try first:** the repository `frostoven/BSC5P-JSON` on GitHub (`bsc5p_min.json`).
  Its page says the conversion scripts are released under CC0 and that use of the catalogue data
  is subject to the terms of NASA's HEASARC archive; it does not state a licence for the data.
  Clone it outside this repo.
- **Convert, do not copy.** `spikes/star-party-sky/build_catalogue.py` reads it and writes
  `games/star-party/public/assets/data/stars.json`: one row per star with right ascension and
  declination in degrees, magnitude, colour index where present, catalogue number and name.
  Under 300 kB.
- **Record it.** Add the file to `content/assets.json` with the source, the catalogue's authors
  (Hoffleit and Warren, 1991) and the terms as you found them. `tools/provenance.mjs` accepts a
  fixed list of licences and this one is not on it: do not pick the nearest name. Write an owner
  question, ask Session A in your questions file ("For Session A") to add a value for it, and until then keep the data
  file on your branch only.
- **The three targets** are not stars. Their positions go in `rules/targets.ts` with the source
  named in a comment: M45 at 3 h 47 m, +24.1 degrees; M42 at 5 h 35 m, -5.4 degrees; M31 at
  0 h 43 m, +41.3 degrees. (Typed from memory; the script checks each against catalogue stars
  known to sit inside or beside it, such as Alcyone for M45 and Theta Orionis for M42.)
- **No model-made star data.** If the catalogue cannot be fetched, stop F2 and say so. Do not
  type star positions from memory.

### The telescope

- **Slewing.** Drag or arrow keys. Top speed 20 degrees a second by eye, 2 in the finder, 0.25 in
  the eyepiece, easing in and out.
- **Focus.** A knob from 0 to 1. The sharp point is seeded once per session. Blur is proportional
  to the distance from it.
- **Seeing.** The image shimmers after any movement and settles over about two seconds.
- **Observed** means: within 0.25 degrees of the target, within 0.03 of sharp focus, and still
  for 3 seconds. Then the notebook page draws itself over 4 seconds and is stamped with the time
  and the altitude.

### The design-check script

`spikes/star-party-sky/sky.py` writes `sky.json` and `REPORT.md`:

- Sidereal time for the chosen instant by the formula above and by a second, independent formula;
  they must agree to a second of time.
- Altitude and azimuth of the three targets and of every hop star at the start and one hour later.
  All targets must stay above 25 degrees.
- Each hop: the two stars' catalogue numbers, magnitudes and separation. Every step must be under
  4.8 degrees (so the next star is already in the finder) and every hop star brighter than
  magnitude 5. From positions typed from memory, the steps are about 3.9, 2.9 and 1.3 degrees to
  Andromeda and 4.2 degrees from the Belt to the Orion Nebula; the catalogue decides. If a route fails, choose another route or another target and say so.
- How many catalogue stars fall in the finder's field along each route. A field with fewer than
  three stars is hard to recognise; report it.

### View and controls

2D canvas; drop three.js from `main.ts`. Stars are discs sized by magnitude and tinted by colour
index. The horizon is a tree line drawn in code under a dark blue gradient. The nebula and the
galaxy are soft shapes drawn in code, as stand-ins for drawings the illustrator would make. No
Moon and no planets in the slice.

| Action | Mouse or touch | Keyboard |
|---|---|---|
| Point | drag | arrow keys |
| Change view | wheel, or the three buttons | 1, 2, 3 |
| Focus | drag the knob | Q and E |
| Tracking | button | T |
| Notebook | button | N |

### Files

```
games/star-party/src/
  rules/sky.ts        time, coordinates, projection
  rules/targets.ts    the three targets and their routes (from sky.json)
  rules/scope.ts      pointing, slewing, focus, seeing, the "observed" test
  rules/night.ts      state, actions, events, the notebook
  rules/hopper.ts     a simulated observer that follows a route
  view/sky.ts  view/eyepiece.ts  ui/notebook.ts  main.ts
```

`window.__test` adds `observe(target)` (the simulated observer finds and focuses it; returns the
log), `pointAt(alt, az)` and `state()`.

### Tests

- `test/sky.test.ts`: sidereal time against `sky.json`; the Pole Star's altitude within one
  degree of the latitude; Sirius crossing the meridian 38.1 degrees up; the projection's
  centre and scale.
- `test/catalogue.test.ts`: the row count; the brightest star is Sirius near magnitude -1.46;
  every position in range.
- `test/routes.test.ts`: every hop within the limits above; `targets.ts` equals `sky.json`.
- `test/scope.test.ts`: the "observed" test, including that movement resets the 3 seconds.
- `test/night.test.ts`: the simulated observer completes all three targets in under six minutes
  of game time, for 50 seeds.
- `test/smoke.cjs`: `observe` for each target; a screenshot of each view.

### Milestones

**F1. The sky.** The script, the catalogue conversion, `sky.ts`, `targets.ts`, their tests.

**F2. Three views.** By eye, finder, eyepiece, with slewing and the horizon. Demo file.

**F3. Three targets.** Routes in the notebook, focus, seeing, the "observed" test, the notebook
page. Done when the simulated observer finds all three in the built page and the report says how
many finder fields were sparse.

**If there is time:** a red-light mode; a choice of hour; the Double Cluster as a fourth target.

### Owner questions (defaults taken)

- The catalogue's terms for a game that is sold. Default: use it for the prototype, keep it off
  main, decide before anything ships.
- Place and date. Default: Flagstaff, Arizona, on 15 December 2026.
- Tracking on by default? Default: yes.
- How dark is the sky: stars to magnitude 4.5 or 5.5 by eye? Default: 5.5.
