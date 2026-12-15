# 07. Birdie

**Parked.** Opens after a strong G3 for either lead game. It carries the hardest networking on
the list.

## Pitch

Online badminton with a shuttlecock that flies like one: it leaves the racket fast, slows hard,
turns cork-first and drops. One against one or two against two, three-minute games, a price of
about $8.

## Why it might sell

- Just Volleyball: one developer, $7.99, over 100,000 copies in its first two and a half days,
  in November 2026 (developer-reported).
- The shuttle's flight is unlike a ball's, so the game cannot be mistaken for that one.

## Why it might not

- One data point, a month old. Fast followers of a hit often arrive to an empty room.
- A neighbour with a similar title exists (Pure Badminton; only its title is known here).
- Real-time online play needs low delay and fair results. That is specialist work.

## Core loop

Serve, rally, score. Depth comes from the shuttle: clears, drops and smashes are the same swing
at different timing and angle, with no special buttons.

## Reused

The kit. Physics may be hand-written (one shuttle, two to four rackets, a net) rather than a
general engine.

## Prototype slice (one machine)

A court, a racket on the pointer or stick, a shuttle with drag proportional to speed squared and
a turning moment that swings it cork-first, a wall or a simple opponent to return it.

**Done when** a rally against the wall feels good after ten minutes and a smash feels different
from a drop.

## Gate

Two gates, in order. First the feel, judged by the owner on one machine. Then a networking spike:
two machines over Steam's relay, with rollback, holding 60 steps a second at 80 ms of delay. Only
after both does content begin.

## Tech notes and risks

- The rules are already deterministic and fixed-step, which rollback needs.
- Transport and lobbies are the untested Steam networking noted in brief 03.
- Shuttle aerodynamics are well documented; tune from published terminal speeds and turn-over
  times, and keep the numbers in a script.

## Slice plan (demo sprint, 15 December 2026)

Session G's work order for the prototype slice above. Folder `games/birdie/` (a copy of the
template). Design-check script `spikes/birdie-flight/flight.py`. Sprint rules:
`docs/demo-sprint.md`. Constants below are a starting proposal; the script fixes them.

One question matters tonight, and the owner answers it alone in ten minutes: does hitting the
shuttle feel good, and does a smash feel different from a drop?

### What the owner plays

A court seen from behind the near baseline. A machine across the net feeds shuttles: high to the
back, short to the front, flat and fast, wide to the backhand. The racket follows the pointer. A
flick of the pointer swings it. The shuttle leaves a fading trail, a mark shows where it lands,
and a label names the shot and its speed.

### The flight

Pure TypeScript in `rules/flight.ts`. The flight is stepped at 240 Hz; the game runs at 60 Hz with
four flight steps each.

- **Drag.** Acceleration is gravity minus `(g / U^2) * |v| * v`, where `U` is the terminal speed.
  `U = 6.7 m/s`, so `g / U^2 = 0.2185 per metre` and the aerodynamic length `U^2 / g` is 4.58 m.
  (Terminal speed is from memory of Cohen and others, "The physics of badminton", New Journal of
  Physics 17, 2015; the owner can confirm it.)
- **What that means.** In level flight a shuttle loses half its speed every 3.2 m, whatever the
  speed. Range grows slowly with power: launched at 40 degrees from the floor, this model carries
  it 11.9 m at 60 m/s, 13.1 m at 80 m/s and 13.9 m at 100 m/s, and it comes down at more than
  80 degrees from level. The court is 13.4 m long. The shape of the flight, not its length, is
  what the player controls. (Those three figures were integrated here on 15 December with a
  step of 1/2400 s; the script reproduces them.)
- **Two exact results to check the integrator against:** the speed in a long vertical drop tends
  to `U`, and with gravity switched off the speed after a distance `x` is `v0 * exp(-x / L)`.
- **Turning cork-first.** The shuttle leaves the strings skirt-first and its axis swings round to
  the direction of travel like a damped pendulum whose stiffness grows with speed. Starting
  values: angular frequency `3 * |v|` radians per second, damping ratio 0.5. Integrated here, a
  60 m/s hit then flips in about 30 ms and is settled in under 60 ms, and a 10 m/s touch takes
  about 180 ms and 330 ms. A summary of the paper gives about 20 ms for the flip and about 80 ms
  of oscillation after a hard hit, longer after a gentle one, and never a full turn. Tune toward
  those. While the shuttle is side-on its drag is up to 80% higher, so a tumbling net shot dies
  quickly.
- **Court.** 13.40 m by 5.18 m for singles. Net 1.55 m at the posts and 1.524 m at the centre.
  Short service line 1.98 m from the net.

### The racket

- **Aim.** The racket head follows the pointer inside the arm's reach: a disc of radius 1.25 m
  around the shoulder, facing the net.
- **Swing.** When the pointer moves faster than a threshold, a swing starts in that direction and
  lasts 60 ms. Its power is the flick speed, scaled from 0 to 1. Head speed is `8 + 37 * power`
  metres per second.
- **Contact.** If the shuttle passes within 0.14 m of the head's path during the swing, it is hit.
  The test is swept, so a shuttle moving 0.4 m in one step cannot pass through the strings.
- **Launch.** Along the string normal, `speed out = 1.75 * head speed + 0.75 * speed in`. The
  normal is the swing direction, tilted 30% of the way toward "forward and 20 degrees up", so a
  reasonable swing goes over the net.
- **Feet.** The player's body moves by itself toward where the shuttle will come down, at up to
  4 m/s after a 0.15 s reaction. A switch gives the feet to the keyboard instead.

That is mapping A. Mapping B, behind `?ctrl=b`: press, pull back and release, like a sling, with
the pull setting power and direction. The owner picks by feel.

The same swing, struck early or late, high or low, gives a smash, a clear or a drop. There are no
shot buttons.

### The design-check script

`spikes/birdie-flight/flight.py` writes `flight.json` and `REPORT.md`:

- Nine reference launches (three speeds at three angles): range, peak height, time of flight and
  the angle of descent.
- The two exact results above, each within 0.5%.
- Flip and settle times after launches at 10, 30 and 60 m/s.
- For each feed the machine uses: where it lands and how long the player has.
- A search showing that from one contact point above the head, mapping A can produce a smash
  (steeper than 5 degrees down, faster than 60 m/s), a clear (landing in the back 2 m) and a drop
  (landing within 2.2 m of the net) by changing power and direction alone.

### Feeder, labels, score

- The feeder is a box at the far service line. It launches the next shuttle 1.5 s after the last
  one lands, from a seeded sequence of four kinds of feed.
- The label after each hit: **smash** (launched downward, over 60 m/s), **clear** (lands in the
  back 2 m), **drop** (lands within 2.2 m of the net), **drive**, **net**, **out**, with the launch
  speed.
- The far court is six zones. A lit zone is the target; landing in it scores.

### View and sound

three.js: the court, lines and net drawn in code, posts, a cone-and-ball shuttle that visibly
turns over, a ring-and-handle racket, a capsule for the player, the feeder. The camera sits
behind and above the near baseline. A fading trail, a landing mark, and a quarter-speed replay of
the last hit on a key.

A hit with no sound feels dead, and feel is the question. Default: a short click made in code with
WebAudio, off with `?sound=0`, written as a stand-in for the kit's audio. It is a placeholder for a
hit the owner records.

### Files

```
games/birdie/src/
  rules/flight.ts     drag, turning, landing (from flight.json)
  rules/court.ts      dimensions, net, zones
  rules/racket.ts     reach, swing, swept contact, launch
  rules/feeder.ts     the feed sequence
  rules/rally.ts      state, actions, events, the shot label, score
  rules/returner.ts   a simulated player that solves for the flick it needs
  view/  ui/  standin/  main.ts
```

`window.__test` adds `rally(n, policy)` (the simulated player returns `n` feeds; returns the log),
`flick(dx, dy, power)` and `state()`.

### Tests

- `test/tables.test.ts`: the constants equal `flight.json`.
- `test/flight.test.ts`: the nine launches within 1% of the script; terminal speed; the shuttle
  cannot pass through the net or the floor between steps.
- `test/turn.test.ts`: flip and settle times; never a full turn.
- `test/racket.test.ts`: swept contact; the launch formula; a swing that misses.
- `test/shots.test.ts`: the search above, as assertions.
- `test/rally.test.ts`: the simulated player returns at least 90% of 200 seeded feeds into the far
  court; the same seed gives the same rally.
- `test/smoke.cjs`: five feeds returned through `rally`; a screenshot with a shuttle in flight
  and its trail; one of a landing mark and label.

### Milestones

**G1. The flight.** The script, `flight.ts`, `court.ts`, their tests.

**G2. Hitting.** The court, mapping A, the feeder, contact, the trail and the landing mark. The
owner can rally against the feeder. Demo file.

**G3. Reading it.** The shot label, zones and score, the replay, mapping B, the hit sound.
Done when the report states, from the simulated player's log, the spread of launch speeds and
landing depths the mapping produced, and says plainly that feel is the owner's to judge.

**If there is time:** an opponent that uses the same solver to return shots, and a game to 11; a
stick mapping for a gamepad.

### Owner questions (defaults taken)

- Mapping A or B? Default: A.
- Should the feet be automatic? Default: yes, so one hand plays.
- A code-made hit sound as a stand-in? Default: yes, clearly marked.
