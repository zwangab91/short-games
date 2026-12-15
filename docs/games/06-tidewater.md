# 06. Tidewater

**Parked.** Opens once the water core has shipped in Big Wave's slice, and only if the owner
decides to pay for art direction.

## Pitch

A small harbour town you build by clicking, on water that moves. No goals, no money, no failure.
Place a quay and the swell breaks on it. Dig a channel and the tide comes in. Build a breakwater
and the boats behind it sit still.

## Why it might sell

- Townscaper: one developer, about a year, roughly 380,000 copies on Steam by May 2021.
- Summerhouse: one developer, eight months, $5, 120,000 copies in about two weeks and $339,000
  net (developer-reported).

## Why it might not

- Terra Toy, a $4.99 terrain sandbox, has 14 reviews. Toys live or die on how they look, and the
  two hits above were made by people who are artists first.
- The owner is not an artist. Without one, this is the weakest candidate on the list.

## Core loop

Click to add, click to remove, watch. Pieces choose their own shape from their neighbours. The
water answers what you build. Take a screenshot.

## Reused

`@short/water` (tides and swell as slow sources and a moving boundary level), Big Wave's
rendering, the kit.

## Prototype slice

A 128 x 128 bay with a slow swell, three kinds of piece (quay, house, breakwater) that snap to a
grid and change the bed, and a fixed camera. No interface beyond the pointer.

**Done when** one still frame from it could pass for a finished game.

## Gate

Show that frame to five strangers. If none of them asks what it is, stop.

## Tech notes and risks

- A tide needs an open boundary whose level rises and falls; the solver currently has walls on
  every side. That is a change to the reference solver first, with a test.
- All the value is in the look: lighting, palette, the shapes of the pieces, how the water
  catches light. Budget for a commissioned artist before writing code.
