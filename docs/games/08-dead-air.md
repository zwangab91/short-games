# 08. Dead Air

**Parked.** The cheapest of the parked games to try: it could be opened as a fourth session at
any time if the owner has attention to spare, because it needs neither the water core nor
networking.

## Pitch

A night alone in a radio listening station. You never leave the desk. Tune the receiver, take
bearings on what you hear, mark them on the chart, log them before the hour. The signals are
routine until one of them is coming from inside the building. About an hour.

## Why it might sell

- Iron Lung: one room, instruments only, about an hour long, about 310,000 copies on Steam
  (third-party estimate), and a film adaptation that opened at $21.5M.
- The Exit 8: one developer, $3.99, 3M copies, about 1.6 hours of average play (tracker estimate).
- Almost no art to make. The game is a panel of dials and a great deal of sound.

## Why it might not

- Horror that works through sound is hard to show in a store-page clip.
- A one-hour game with no endless mode sits squarely inside Steam's refund window.

## Core loop

Sweep the band. Find a signal in the noise. Turn the loop antenna until it fades to get a
bearing. Two bearings from different times, or a second antenna, fix a position on the chart.
Decode what can be decoded. Log it. The schedule tightens, and the positions start to make a
shape.

## Reused

The kit. Its audio layer is the engine here: noise, tones, Morse, fading and interference are all
synthesised with WebAudio, which the kit exposes.

## Prototype slice

One receiver dial, a spectrum display, a rotating antenna with a signal-strength meter, three
signals, a chart to mark. Five minutes long.

**Done when** a tester wearing headphones can find and fix all three signals unaided.

## Gate

The tester reports unease at the third signal with nothing on screen but a display and a needle.

## Tech notes and risks

- No voices from a model, ever. Any voice is the owner's own, recorded, or there is none: numbers
  can be tones.
- Synthesised sound made by code a session wrote sits in the unsettled zone of Steam's AI
  disclosure (`docs/platform.md`, section 4). It matters more here than anywhere else, because
  here the sound is the product. Owner's call before work starts.
- Sound cannot be judged in a cloud container. Every milestone needs the owner's ears.

## Slice plan (demo sprint, 15 December 2026)

Session D's work order for the prototype slice above. Folder `games/dead-air/` (a copy of the
template; replace the cube). Design-check script `spikes/dead-air-df/df.py`. Sprint rules:
`docs/demo-sprint.md`. Positions, frequencies and tolerances below are a starting proposal; the
script fixes them, and the code and this section are then updated from its output.

### What the owner plays

About five minutes at one desk. A receiver dial, a spectrum trace, a signal meter, a loop antenna
on a ring, a switch between two listening posts, and a chart.

1. Tune to the first signal on the watch list. Hear its tone rise out of the noise.
2. Turn the loop until the signal fades to nothing. The loop now points along the line to the
   transmitter. Log the bearing: a line appears on the chart through your station.
3. Switch to the remote loop on the ridge and do it again. Two lines cross. Mark the crossing.
4. A second signal comes and goes; the same work, under time pressure.
5. A third signal that is not on the list. From the ridge its line runs straight through your own
   station. From your own loop it has no null at all, and it is getting stronger.

### The model

All of this is `rules/`: plain numbers, no audio, no DOM. The sound and the needles are drawn from
it and never feed back into it.

- **Chart.** 100 km by 100 km, x east, y north, bearings in degrees clockwise from north.
  Station A (you) at (38, 34). Station B (the ridge) at (71, 52).
- **Signals.** Each has a frequency, a position, a strength at 10 km, a keying pattern and a
  schedule.

  | Id | Frequency | Position | From A | From B | On the air |
  |---|---|---|---|---|---|
  | beacon | 4,172 kHz | (20, 62) | 327 degrees, 33 km | 281 degrees, 52 km | always |
  | trawler | 6,330 kHz | (84, 20) | 107 degrees, 48 km | 158 degrees, 35 km | from 1:15, 25 s on, 15 s off |
  | third | 5,105 kHz | Station A itself | no null | 241 degrees, 38 km | from 2:40, rising 2 dB every 20 s |

- **Strength at a station**, in dB over the noise floor: `S = S10 - 20 * log10(range / 10 km)`.
- **Loop antenna.** Gain in dB is `20 * log10(max(0.03, abs(sin(loop - bearing))))`: a figure of
  eight with a null 30 dB deep when the loop points at the source. A line, not an arrow: the null
  repeats at 180 degrees, which is why two stations are needed.
- **Receiver.** Response in dB is `-3 * (offset / 1.2 kHz)^2`, floored at -60.
- **What is heard and shown.** For each signal on the air: `level = S + loop gain + receiver
  response`. The meter reads the power sum of all levels and the noise floor, through a needle
  that rises in 0.25 s and falls in 0.6 s, with 1 dB of seeded jitter. The spectrum trace is the
  same sum computed across 200 kHz around the dial.
- **The third signal at Station A** ignores the loop (gain 0 dB at every angle) and pins the meter
  by the end of the watch.
- **Logging.** `logBearing` records station, dial frequency, loop angle and time, and draws the
  line. It counts for a signal if the dial is within 1.5 kHz and the signal is on the air.
  Bearing error is measured modulo 180 degrees.
- **Fixing.** `markFix(x, y)` scores the distance to the true position of the signal whose two
  newest bearings (one per station) were logged. A fix within 5 km is accepted; the script sets
  the radius.

Why bracketing is the skill: 2 degrees off the null the signal is already 29 dB down, so on a
strong signal the null is sharp. On a weak one the signal sinks into the noise several degrees
either side, and the player must find both edges and take the middle.

### The design-check script

`spikes/dead-air-df/df.py` writes `df.json` and `REPORT.md`. It must establish:

- For each signal and station: true bearing, range, strength, and the width of the null at the
  noise floor.
- Position error of a fix when each bearing is off by 2 degrees: about `sqrt(rA^2 + rB^2) * 0.035
  / sin(crossing angle)`. Move transmitters until every crossing angle is between 35 and 145
  degrees and that error is under 4 km, then set the acceptance radius at 1.5 times the worst case.
  (With the positions above the crossings are 46 and 51 degrees and the errors 3.0 and 2.7 km.)
- Three simulated operators over 200 seeds each: **careful** (finds peaks on the trace, brackets
  each null, logs from both stations, marks the crossing), **sloppy** (logs at the first meter dip
  without bracketing) and **one station** (never switches). Targets: careful fixes all three
  inside the watch at least 95% of the time; sloppy misses the radius on at least half its fixes;
  one station fixes nothing.
- The length of the watch: careful's 90th percentile finishing time plus 60 seconds.

### Sound

The kit has no audio yet, so write a stand-in under `src/standin/audio.ts` for the part of the
`Audio` interface in `docs/tech.md` you use (`ctx`, `unlock`, `input`). Everything is WebAudio made
in code:

- Noise: a 2 s looped buffer of seeded white noise through a 300 to 2,700 Hz band-pass.
- Each signal: one sine oscillator and one gain. Pitch is `abs(700 Hz + tuning offset)`, so the
  note slides as the dial moves, as on a real receiver. Gain follows `level`.
- Keying comes from the rules (`keyDown(signal, step)`): the beacon repeats a call sign in Morse,
  the trawler sends fast irregular groups, the third is an unkeyed carrier swelling at about one
  beat a second.
- No voices of any kind.

### Controls

| Action | Mouse or touch | Keyboard |
|---|---|---|
| Tune | drag the knob, or the wheel | Left and Right; Shift for 0.1 kHz steps |
| Turn the loop | drag the ring | A and D; Shift for half-degree steps |
| Switch station | the A / B switch | Tab |
| Log the bearing | LOG | Enter |
| Mark a fix | click the chart | none |
| Pause | corner button | Escape |

### View

DOM and 2D canvas only; drop three.js from `main.ts`. One dark panel: amber for the trace, the
meter and the lamps, dim green for the chart grid. Shapes drawn in code. Text from the string table.

### Files

```
games/dead-air/src/
  rules/chart.ts      stations, signals, bearings, ranges (the table above, from df.json)
  rules/receive.ts    loop gain, receiver response, levels, meter, spectrum
  rules/watch.ts      schedule, keying, state, actions (tune, turn, switch, logBearing, markFix), events
  rules/operators.ts  the three simulated operators
  view/panel.ts       dial, trace, meter, ring, switch, lamps
  view/chart.ts       grid, stations, bearing lines, marks
  view/sound.ts       the WebAudio graph, driven by a snapshot each frame
  standin/audio.ts
  main.ts
```

`window.__test` adds `operate(name)` (runs a simulated operator to the end of the watch and
returns the log), `levels()` and `state()`.

### Tests

- `test/tables.test.ts`: `chart.ts` equals `df.json`.
- `test/receive.test.ts`: the null is at the true bearing for every signal and station; 90 degrees
  off the null the level equals `S`; the receiver curve; the third signal varies by under 1 dB
  round the full circle at A, and its bearing line from B passes within 0.5 km of A.
- `test/watch.test.ts`: schedule times; keying is a function of the step; the same seed gives the
  same meter trace; a bearing counts only when tuned and on the air; fix scoring.
- `test/operators.test.ts`: the three targets above, over 200 seeds, with the run count stated.
- `test/smoke.cjs`: load the build, run `operate('careful')`, check the end state, take a
  screenshot with both lines of a fix on the chart and one of the end card. After a simulated
  click, assert the audio graph exists and that each signal's gain matches `levels()`.

### Milestones

**D1. The model.** The script, `rules/` and every test except the smoke test.
Done when `npm run check` passes and the operator targets hold.

**D2. The desk.** Dial, trace, meter, ring, station switch, LOG, chart with lines and marks, sound.
The beacon and the trawler can be found and fixed by hand.
Done when the smoke test passes, the screenshot shows a fix, and the demo file is written.

**D3. The watch.** The watch list, three or four prompts for the first signal, the schedule, the
third signal, the end card.
Done when the careful operator finishes the watch in the built page, and the report says which
parts only a person wearing headphones can judge.

**If there is time:** a sense switch that tells which end of a line the signal is on; call signs
the player copies onto a pad to tell stations apart; a second night made from a seed.

### Owner questions (defaults taken)

- Synthesised sound and Steam's disclosure question: the brief says this is your call before work
  starts. Default: build the prototype, ship nothing.
- Is a line through your own station the right third signal, or should it be a source that moves
  toward you between bearings? Default: your own station.
- Real Morse letters or abstract pulses? Default: real Morse with invented call signs.
