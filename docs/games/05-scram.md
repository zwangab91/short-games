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
