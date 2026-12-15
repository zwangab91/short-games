# 05. Scram

**Parked.** Opens after a strong G3 for either lead game, and after a networking spike has
succeeded (it shares that work with Full Table).

## Pitch

Three players run a failing reactor for a fifteen-minute shift. One sees only the gauges. One has
only the manual. One has only the switches. Faults are generated, so no two shifts match and
nobody can learn the answers. Talk fast.

## Why it might sell

- Asymmetric talking games have a long tail and a clear hook for streams and friend groups.
- The Past Within, a two-player communication puzzle, passed a million copies on Steam at $6
  (developer-reported; a four-person studio with an existing audience).
- The 2026 friend-group hits (Bombanana, Worst Class Ever, Meccha Chameleon) show the size of
  the audience for cheap games played on a call.

## Why it might not

- The best-known game of this kind has owned the idea for a decade. A reactor has to be more
  than a new skin: the generated faults and a plant that responds continuously are the claim.
- It needs three players every time. No solo mode means a smaller market and harder testing.

## Core loop

A fault begins. The gauges move. The gauge reader describes them, the manual reader finds the
matching diagnosis and procedure, the operator carries it out in order, under a clock. Faults
overlap as the shift goes on. Scram the reactor too early and the shift is lost; too late and so
is the plant.

## Reused

The kit, and whatever networking Full Table proves. The owner's physics background, for a plant
model that behaves believably.

## Prototype slice (browser only)

Three tabs linked with `BroadcastChannel`, one per role. A plant model with five quantities, ten
fault types, a generator, and a manual produced from the same tables.

**Done when** a test proves that every generated fault has exactly one diagnosis consistent with
the manual, and three testers on a call can finish a shift.

## Gate

The testers ask for a second shift without being asked.

## Tech notes and risks

- The generator and the manual must come from one table, with a solver in the tests that confirms
  each shift is winnable. This is the same discipline as House Edge's balance script.
- The manual is a lot of player-facing text. Generate its tables; the owner writes the prose.
- Voice is left to Steam or Discord.

## Slice plan (demo sprint, 15 December 2026)

Session H's work order for the prototype slice above. Folder `games/scram/` (a copy of the
template; replace the cube). Design-check script `spikes/scram-plant/plant.py`. Sprint rules:
`docs/demo-sprint.md`. Every constant below is a starting proposal. The script decides them, and
the code and this section are then updated from its output.

### What the owner plays

Three screens, one per role, joined on one machine. A fourth, solo view shows all three at once,
so one person can judge the slice tonight and the tests can drive it.

- **Gauges** sees five needles with trend arrows and a row of unlabelled alarm tiles. Nothing else.
- **Manual** sees the generated manual: symptoms, diagnoses, procedures, a glossary of switch
  names. No needles, no switches.
- **Operator** sees a panel of labelled switches and their lamps. No needles, no manual.

A fault starts. The needles move. Gauges describes them, Manual finds the one diagnosis that fits
and reads out the procedure, Operator carries it out. Faults arrive faster and begin to overlap.

### The plant

Pure TypeScript in `rules/plant.ts`, stepped at 10 Hz. Five quantities are shown:

| Symbol | Quantity | Normal | Plant is lost if, for 10 s |
|---|---|---|---|
| P | reactor power, % | 100 | above 118 |
| T | coolant temperature, C | 300 | above 330 |
| p | primary pressure, bar | 155 | above 172 or below 120 |
| F | coolant flow, % | 100 | below 40 while P is above 30 |
| L | steam generator level, % | 50 | below 10 or above 90 |

Starting equations, per second:

```
reactivity   rho  = rho_rods - 0.004 * (T - 300)
power        dP   = P * rho / 0.8                        (floor at 0.5 after a scram: decay heat)
heat out     Q    = 100 * min(1, L / 30) * max(0.15, sqrt(F / 100)) * (T - Ts) / 30
             Ts   = 270 - 0.15 * (load - 100)
temperature  dT   = (P - Q) / 20
pressure     dp   = (155 + 1.2 * (T - 300) - p) / 8 + heaters - spray - relief - leak
level        dL   = (feed - Q) / 40
flow         F    = 50 * pumpA + 50 * pumpB              (each pump runs down over 6 s)
```

Automatic controllers hold pressure and level at their normal values until a fault or a switch
takes them out of automatic. A scram sets `rho_rods` to -0.08.

It is a toy with the right signs, and the owner, as a physicist, is the judge of whether it
behaves believably. What it must have is negative feedback (hotter means less power), a
temperature that follows the balance of power and cooling, and a pressure that follows temperature.

### Faults

Ten faults. Each changes one thing in the plant, and each has a procedure of three to five switch
actions, some with a condition ("when p is below 150"). The signature is the trend of each needle
over the first 20 seconds: `++` fast up, `+` up, `0` steady, `-` down, `--` fast down.

| # | Fault | P | T | p | F | L | Procedure in outline |
|---|---|---|---|---|---|---|---|
| 1 | Pump A trips | - | + | + | -- | 0 | Rods in two notches, check pump B, restart pump A after 30 s |
| 2 | Rods drive out | ++ | + | + | 0 | - | Rod control to manual, three notches in, scram above 112 |
| 3 | A rod drops | -- | - | - | 0 | + | Load down to match, no rod withdrawal for 60 s |
| 4 | Feed pump trips | 0 | + | + | 0 | -- | Auxiliary feed on, load to 70, scram if level is under 15 |
| 5 | Feed valve sticks open | + | - | - | 0 | ++ | Feed control to manual, valve to 40%, isolate above 80 |
| 6 | Steam line breaks | + | -- | -- | 0 | - | Close the steam isolation valve, auxiliary feed on, scram above 110 |
| 7 | Small primary leak | 0 | 0 | - | 0 | 0 | Make-up pump on, heaters on, power to 50 if pressure is under 135 |
| 8 | Heaters stick on | 0 | 0 | + | 0 | 0 | Open the heater breaker, spray by hand back to 155 |
| 9 | Spray valve sticks open | 0 | 0 | -- | 0 | 0 | Close the spray block valve, heaters on |
| 10 | Temperature channel fails | 0 | + | 0 | 0 | 0 | Select the backup channel. Do not touch the rods |

Faults 7 and 9 differ only in how fast pressure falls, so Gauges has to say how fast. Fault 10 is
a lie told by an instrument: temperature appears to rise while pressure stays put, which the real
plant cannot do. A crew that treats it as real causes a real transient.

### The design-check script

`spikes/scram-plant/plant.py` writes `plant.json` and `REPORT.md`. It must show:

- **Stability.** With no fault, 15 minutes at 100%, 80% and 60% power drift by less than 0.5% in
  every quantity.
- **Signatures.** Simulate each fault at three severities from each of the three power levels.
  Choose the thresholds between `0`, `+` and `++` so that the ten signatures are distinct in all 90
  cases. If two collide, change the plant constants or the fault, not the threshold alone.
- **Procedures work.** Followed with four seconds between steps, each procedure brings the plant
  back inside its limits within 90 seconds, from every case above.
- **Mistakes cost.** The wrong procedure for a fault, or the right one twelve seconds a step,
  loses the plant in a stated share of cases. Report it; it is the difficulty dial.
- **Overlaps.** For each ordered pair of faults 40 seconds apart, whether the second can still be
  told apart and both procedures completed. The generator may only use pairs that pass.

### The manual comes from the same table

`rules/faults.ts` is the single source. `rules/manual.ts` turns it into the manual's pages: an
index by "what moved most", a discriminating table, one page per procedure, a glossary. Tables are
generated; the connecting prose is `ai-draft` text for the owner.

The brief's "done when" is a test: for every fault the generator can produce, the manual's tables
lead to exactly one diagnosis, and it is the true one.

### Shift, scoring, scram

A shift is 15 minutes and a seeded list of faults: one at 0:30, then every 60 to 90 seconds, with
overlapping pairs after 6:00, and a last fault whose procedure ends in a scram.

- The plant is lost if any limit is exceeded for 10 seconds.
- The shift is lost if the crew scrams when no procedure calls for it.
- The score is the energy delivered: the sum of P over the shift.

### Three tabs

`BroadcastChannel('scram:' + room)`. The first tab in a room is the host and runs the rules. The
others send actions and receive state ten times a second, cut down to what their role may see.

```
hello { role }        client to host
action { ... }        client to host: a switch, a notch, the scram
state { step, view }  host to clients
ended { result }
```

`?room=abc&role=gauges|manual|operator|all`. If the host tab closes, the others say so. The
filtering is for play, not security. Three tabs need a served page (`npm run dev`); the demo file
opens in the solo view and says so, because pages opened from `file://` may not share a channel.

### Files

```
games/scram/src/
  rules/plant.ts      the equations and limits
  rules/faults.ts     the ten faults, their effects and procedures (from plant.json)
  rules/manual.ts     the manual's pages, generated
  rules/shift.ts      generator, state, actions, scoring
  rules/crew.ts       simulated crews
  net/room.ts         the channel and the host
  ui/gauges.ts  ui/manual.ts  ui/operator.ts  ui/solo.ts  ui/lobby.ts
  main.ts
```

DOM and 2D canvas only; drop three.js from `main.ts`. `window.__test` adds `crew(name)` (plays the
shift with a simulated crew and returns the log), `state()` and `role()`.

### Tests

- `test/tables.test.ts`: `plant.ts` and `faults.ts` equal `plant.json`.
- `test/plant.test.ts`: stability; each limit; scram; the signs of each feedback.
- `test/diagnosis.test.ts`: exactly one diagnosis for every fault, severity and power level, read
  through the generated manual only.
- `test/procedures.test.ts`: each procedure recovers the plant; the wrong one does not.
- `test/shift.test.ts`: 300 seeded shifts. A perfect crew taking 4 s a step wins at least 95%. A
  crew taking 12 s a step wins between 40% and 70%. Nobody at the panel always loses. A crew that
  scrams at the first alarm always loses the shift. State the run count.
- `test/room.test.ts`: the message protocol against a fake channel; a role's view contains nothing
  another role alone should see.
- `test/smoke.cjs`: three pages in one browser context join a room and a simulated crew clears the
  first two faults; one screenshot per role and one of the solo view.

### Milestones

**H1. The plant.** The script, `plant.ts`, `faults.ts`, their tests.

**H2. The manual and the crews.** `manual.ts`, the diagnosis and procedure tests, `crew.ts`, the
shift generator without overlaps.

**H3. Three screens.** The role screens, the solo view, the lobby, the channel, the smoke test.
Demo file.
Done when the owner can play a shift alone in the solo view and the screenshots show each role
seeing only its own part.

**H4. A full shift.** Overlapping faults, the scoring, the end card.

**If there is time:** a printable manual page; a practice mode with one fault at a time; a harder
manual in which two procedures share their first steps.

### Owner questions (defaults taken)

- Is the plant believable enough, and should it be named as a pressurised-water reactor or kept
  fictional? Default: fictional, unnamed.
- Should a correct final scram count as winning the shift or as a draw? Default: winning.
- Numbers on the gauges, or needles only? Default: needles and trend arrows only, so that Gauges
  has to describe.
