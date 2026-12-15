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
