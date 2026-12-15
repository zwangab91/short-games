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
