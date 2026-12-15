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
